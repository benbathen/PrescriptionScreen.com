import { Injectable } from '@angular/core';
import type { jsPDF as JsPDFDocument } from 'jspdf';
import {
  ConfirmedAdverseReactionRecord,
  EvidenceSummaryPacket,
  Medication,
  MedicationReferenceInfo,
  PatientProfile,
} from '../models/health.models';
import {
  calculateMedicationRiskScore,
  hasAlteredCyp450Phenotype,
  isWarningOnlyFlag,
} from '../utils/medication-risk-score';
import type { ClinicalEvidenceSummary } from '../utils/clinical-evidence-summary';
import {
  buildClinicalTierClassification,
  type ClinicalTierClassificationReport,
  URGENT_SYMPTOM_EVALUATION_NOTICE,
  EXTRACTED_RECORD_REVIEW_NOTICE,
  SCOPE_AND_LIMITATIONS_NOTICE,
} from '../utils/clinical-tier-classifier';
import {
  evaluateDrugSpecificPgx,
  normalizeDrugGenericKey,
  resolveCanonicalGenePhenotype,
  type ClinicalActionTier,
  type ResolvedGeneStatus,
} from '../utils/clinical-pgx-rules';

export interface DiscussionPacketExportData {
  packet: EvidenceSummaryPacket;
  medications: Medication[];
  dnaFindings: any[];
  interactions: any[];
  questions: string[];
  medicalHistory: string;
  patient: PatientProfile | null;
  prrFindings?: any[];
  enzymeMetabolism?: Record<
    string,
    { gene: string; phenotype: string; genotype?: string; isDefective: boolean; source: string }
  >;
  hasGeneticData?: boolean;
  hasCyp450GeneticVariation?: boolean;
  confirmedAdverseReactions?: ConfirmedAdverseReactionRecord[];
  clinicalEvidenceSummary?: ClinicalEvidenceSummary;
  clinicalTierReport?: ClinicalTierClassificationReport;
}

interface NormalizedRedFlagCard {
  name: string;
  genericName: string;
  dose: string;
  route: string;
  frequency: string;
  isDiscontinued: boolean;
  badgeText: string;
  primaryReason: string;
  gene?: string;
  phenotype?: string;
  fullExplanation: string;
  reasons: string[];
  prrValue?: number;
  chiSquare?: number;
  boxedWarningSummary?: string;
  recommendation: string;
  riskScore: number;
  riskTier: string;
  hasBlockedMetabolicPathway: boolean;
  isWarningOnly: boolean;
  isDualMetabolicAdrContraindicated?: boolean;
  isContraindicatedBadge?: boolean;
  isHighPrioritySafetyAlert?: boolean;
  hasMultipleSeriousRisks?: boolean;
}

type RgbColor = [number, number, number];

/**
 * Sanitizes text for jsPDF's standard built-in Type1 Helvetica font (Latin-1 / WinAnsi).
 *
 * CRITICAL: In jsPDF 2.x, passing ANY character with charCode > 255 (such as Greek chi 'χ'
 * in 'χ²', '≥', '→', or emojis) causes jsPDF to fall back to raw UTF-16BE byte encoding on
 * that entire line, rendering wide gaps between every ASCII letter ('D i s p r o p o r t...')
 * and garbling glyphs ('Ç²'), which doubles line width and overflows right-hand borders.
 *
 * Converting all symbols to clean ASCII / Latin-1 (<= 255) completely prevents this bug.
 */
export function sanitizePdfText(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  let text = String(raw);
  if (!text) return '';

  text = text
    // Statistical / mathematical symbols
    .replace(/[χΧ][²2]/g, 'Chi-sq')
    .replace(/[χΧ]/g, 'Chi')
    .replace(/≥/g, '>=')
    .replace(/≤/g, '<=')
    .replace(/≠/g, '!=')
    .replace(/≈/g, '~')
    .replace(/±/g, '+/-')
    .replace(/×/g, 'x')
    .replace(/÷/g, '/')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    // Arrows
    .replace(/[→⇒➔➜]/g, '->')
    .replace(/[←⇐]/g, '<-')
    .replace(/[↔⇔]/g, '<->')
    // Punctuation & typography outside strict Latin-1 (0x00-0xFF)
    .replace(/[•▪▸►●]/g, '\u00B7') // Latin-1 middle dot (charCode 183)
    .replace(/—/g, ' - ')
    .replace(/[–−]/g, '-')
    .replace(/…/g, '...')
    .replace(/[‘’‚]/g, "'")
    .replace(/[“”„]/g, '"')
    .replace(/[\u00A0\u2000-\u200B\u202F\u205F\u3000]/g, ' ')
    .replace(/[\uFEFF\u200C\u200D]/g, '');

  // Strip any remaining non-Latin-1 codepoints (> 255) so jsPDF can NEVER enter UTF-16BE mode
  let clean = '';
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code === 10 || code === 13 || (code >= 32 && code <= 126) || (code >= 160 && code <= 255)) {
      clean += text[i];
    }
  }

  return clean
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/ *\n */g, '\n')
    .trim();
}

@Injectable({
  providedIn: 'root',
})
export class PdfExportService {
  /**
   * Generates and triggers download of the complete Physician Discussion Packet & Clinical Dossier as a PDF.
   */
  async exportDiscussionPacketPdf(
    data: DiscussionPacketExportData
  ): Promise<{ success: boolean; filename: string }> {
    const doc = await this.buildDiscussionPacketDocument(data);
    const patientName = data.patient?.name || data.packet.patientProfile?.name || 'Patient';
    const cleanPatientName = patientName.replace(/[^a-zA-Z0-9_-]/g, '_');
    const filename = `Prescription_Screen_Physician_Discussion_Packet_${cleanPatientName}.pdf`;

    doc.save(filename);

    return {
      success: true,
      filename,
    };
  }

  /**
   * Builds the jsPDF document instance (exposed cleanly for testing and export).
   */
  async buildDiscussionPacketDocument(data: DiscussionPacketExportData): Promise<JsPDFDocument> {
    const {
      packet,
      medications,
      dnaFindings,
      interactions,
      questions,
      medicalHistory,
      patient,
      prrFindings = [],
      enzymeMetabolism,
    } = data;

    const safeMeds = Array.isArray(medications) ? medications : [];
    const safeLabFindings = Array.isArray(packet.laboratoryFindings) ? packet.laboratoryFindings : [];
    const rawDnaFindings = Array.isArray(dnaFindings) ? dnaFindings : [];
    const safeInteractions = Array.isArray(interactions) ? interactions : [];
    const safeQuestions = Array.isArray(questions) ? questions : [];
    const safeConfirmedMeds = Array.isArray(packet.confirmedMedications)
      ? packet.confirmedMedications
      : [];

    const cypTiles =
      data.hasGeneticData === false
        ? []
        : this.buildCypHeaderTiles(safeLabFindings, enzymeMetabolism, rawDnaFindings);
    const hasGeneticData =
      typeof data.hasGeneticData === 'boolean'
        ? data.hasGeneticData && (cypTiles.length > 0 || safeLabFindings.length > 0 || rawDnaFindings.length > 0)
        : cypTiles.length > 0 || safeLabFindings.length > 0 || rawDnaFindings.length > 0;
    const safeDnaFindings = hasGeneticData ? rawDnaFindings : [];

    // Consolidate ALL red-flagged / elevated-risk medications from packet, medications, DNA findings, and PRR signals
    const redFlagCards = this.collectRedFlaggedMedications(
      safeConfirmedMeds,
      safeMeds,
      safeDnaFindings,
      prrFindings,
      hasGeneticData,
      safeInteractions
    );

    const hasCnsOrPsychiatricMed = this.hasPsychiatricOrCnsMedication(safeMeds, redFlagCards);

    // Create Letter portrait document (215.9 x 279.4 mm)
    const { jsPDF } = await import('jspdf');
    const doc = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'letter',
      compress: true,
    });

    const pageWidth = doc.internal.pageSize.getWidth(); // 215.9 mm
    const pageHeight = doc.internal.pageSize.getHeight(); // 279.4 mm
    const margin = 14;
    const contentWidth = pageWidth - margin * 2; // 187.9 mm
    const bottomMargin = 18;
    const topMargin = 16;
    let y = 13;

    // Color Palette (Executive Clinical Editorial)
    const INK_PRIMARY: RgbColor = [15, 23, 42]; // slate-900
    const INK_SECONDARY: RgbColor = [51, 65, 85]; // slate-700
    const INK_MUTED: RgbColor = [100, 116, 139]; // slate-500
    const TEAL_DARK: RgbColor = [15, 118, 110]; // teal-700
    const TEAL_LIGHT_BG: RgbColor = [240, 253, 250]; // teal-50
    const TEAL_BORDER: RgbColor = [153, 246, 228]; // teal-200
    const BORDER_SUBTLE: RgbColor = [226, 232, 240]; // slate-200
    const SURFACE_SOFT: RgbColor = [248, 250, 252]; // slate-50
    const CRIMSON: RgbColor = [185, 28, 28]; // red-700
    const CRIMSON_DARK: RgbColor = [153, 27, 27]; // red-800
    const CRIMSON_BG: RgbColor = [254, 242, 242]; // red-50
    const CRIMSON_BORDER: RgbColor = [252, 165, 165]; // red-300
    const AMBER: RgbColor = [180, 83, 9]; // amber-700
    const AMBER_DARK: RgbColor = [120, 53, 15]; // amber-900
    const AMBER_BG: RgbColor = [255, 251, 235]; // amber-50
    const AMBER_BORDER: RgbColor = [252, 211, 77]; // amber-300
    const EMERALD: RgbColor = [21, 128, 61]; // green-700

    // Safe text helpers — EVERY string passes through sanitizePdfText before measurement or drawing
    const splitLines = (value: unknown, maxWidth: number): string[] => {
      const cleaned = sanitizePdfText(value);
      if (!cleaned) return [];
      return doc.splitTextToSize(cleaned, Math.max(10, maxWidth));
    };

    const putText = (
      value: string | string[],
      xPos: number,
      yPos: number,
      options?: { align?: 'left' | 'center' | 'right' }
    ): void => {
      const payload = Array.isArray(value)
        ? value.map((line) => sanitizePdfText(line))
        : sanitizePdfText(value);
      if (options) {
        doc.text(payload, xPos, yPos, options);
      } else {
        doc.text(payload, xPos, yPos);
      }
    };

    const measureWidth = (value: unknown): number => doc.getTextWidth(sanitizePdfText(value));

    const getRiskPalette = (
      score: number,
      isWarningOnly: boolean = false,
      _hasBlockedMetabolicPathway: boolean = false
    ): { accent: RgbColor; accentDark: RgbColor; bg: RgbColor; border: RgbColor } => {
      if (score >= 7 && !isWarningOnly) {
        return { accent: CRIMSON, accentDark: CRIMSON_DARK, bg: CRIMSON_BG, border: CRIMSON_BORDER };
      }
      if (isWarningOnly || score >= 3) {
        return { accent: AMBER, accentDark: AMBER_DARK, bg: AMBER_BG, border: AMBER_BORDER };
      }
      return { accent: EMERALD, accentDark: TEAL_DARK, bg: [240, 253, 244], border: [187, 247, 208] };
    };

    // Helper: Draw running header on subsequent pages
    const drawRunningHeader = (): void => {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      doc.setTextColor(...INK_MUTED);
      putText(
        hasGeneticData
          ? 'PRESCRIPTION SCREEN  |  HEALTHCARE PROFESSIONAL DISCUSSION PACKET & GENOMIC DOSSIER'
          : 'PRESCRIPTION SCREEN  |  HEALTHCARE PROFESSIONAL DISCUSSION PACKET & SAFETY BRIEFING',
        margin,
        9
      );
      doc.setFont('helvetica', 'normal');
      putText('CONFIDENTIAL MEDICAL RECORD', pageWidth - margin, 9, { align: 'right' });
      doc.setDrawColor(...BORDER_SUBTLE);
      doc.setLineWidth(0.3);
      doc.line(margin, 11.2, pageWidth - margin, 11.2);
    };

    // Helper: Ensure vertical space or add a new page
    const ensureSpace = (neededHeight: number): void => {
      if (y + neededHeight > pageHeight - bottomMargin) {
        doc.addPage();
        y = topMargin;
        drawRunningHeader();
      }
    };

    // Helper: Print wrapped text and advance y
    const printWrapped = (
      text: string,
      fontSize: number,
      fontStyle: 'normal' | 'bold' | 'italic',
      colorRgb: RgbColor,
      maxWidth: number,
      lineSpacingMm: number,
      xPos: number = margin
    ): number => {
      doc.setFont('helvetica', fontStyle);
      doc.setFontSize(fontSize);
      doc.setTextColor(...colorRgb);
      const lines = splitLines(text, maxWidth);
      const totalBlockHeight = lines.length * lineSpacingMm;
      ensureSpace(totalBlockHeight + 2);
      putText(lines, xPos, y + fontSize * 0.34);
      y += totalBlockHeight;
      return totalBlockHeight;
    };

    // Helper: Editorial section header with crisp clinical teal left accent bar
    const drawSectionHeader = (title: string, subtitle?: string): void => {
      const innerHeaderW = contentWidth - 7;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      const titleLines = splitLines(title, innerHeaderW);

      let subLines: string[] = [];
      if (subtitle) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        subLines = splitLines(subtitle, innerHeaderW);
      }

      const headerH =
        titleLines.length * 4.1 + (subLines.length > 0 ? 1.0 + subLines.length * 3.3 : 0) + 3.2;

      ensureSpace(headerH + 8);
      y += 2.5;

      // Left teal editorial bar
      doc.setFillColor(...TEAL_DARK);
      doc.roundedRect(margin, y, 1.8, headerH - 1.5, 0.7, 0.7, 'F');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(...INK_PRIMARY);
      putText(titleLines, margin + 4.5, y + 3.4);

      if (subLines.length > 0) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(...INK_MUTED);
        putText(subLines, margin + 4.5, y + 3.4 + titleLines.length * 4.1 + 0.3);
      }

      // Clean subtle hairline underline
      doc.setDrawColor(...BORDER_SUBTLE);
      doc.setLineWidth(0.3);
      doc.line(margin, y + headerH, pageWidth - margin, y + headerH);

      y += headerH + 3.5;
    };

    // =========================================================================
    // 1. EXECUTIVE COVER HEADER BANNER
    // =========================================================================
    const defaultTitle = hasGeneticData
      ? 'Physician Discussion Packet & Genomic Safety Dossier'
      : 'Physician Discussion Packet & Medication Safety Briefing';
    const rawPacketTitle = sanitizePdfText(packet.title || '');
    const resolvedTitle =
      rawPacketTitle &&
        rawPacketTitle.toLowerCase() !== 'medication information and source summary' &&
        (hasGeneticData || !/genomic|dna|pharmacogenom/i.test(rawPacketTitle))
        ? rawPacketTitle
        : defaultTitle;

    const coverBottomSubtitle = hasGeneticData
      ? 'Prescription Screen Pharmacogenomic Decision Support  \u00B7  CPIC Level A & FDA FAERS Surveillance'
      : 'Prescription Screen Medication Safety Briefing  \u00B7  FDA FAERS & Drug-Interaction Review';

    const metaColW = 54;
    const leftTitleMaxW = contentWidth - metaColW - 14;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12.2);
    const coverTitleLines = splitLines(resolvedTitle, leftTitleMaxW);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.4);
    const coverSubLines = splitLines(coverBottomSubtitle, leftTitleMaxW);

    const titleStartOffset = 12.2;
    const titleBlockH = coverTitleLines.length * 5.0;
    const subBlockH = coverSubLines.length * 3.4;
    const bannerH = Math.max(27, titleStartOffset + titleBlockH + 1.4 + subBlockH + 3.8);

    // Dark slate background with left clinical teal bar
    doc.setFillColor(15, 23, 42);
    doc.roundedRect(margin, y, contentWidth, bannerH, 2.5, 2.5, 'F');
    doc.setFillColor(20, 184, 166); // teal-500 accent strip
    doc.roundedRect(margin, y, 2.8, bannerH, 1.2, 1.2, 'F');

    // Top-left dossier pill + audience label
    const pillLabel = hasGeneticData ? 'CLINICAL GENOMIC DOSSIER' : 'MEDICATION SAFETY BRIEFING';
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.2);
    const pillW = Math.min(measureWidth(pillLabel) + 6, 48);
    doc.setFillColor(15, 118, 110);
    doc.roundedRect(margin + 6.5, y + 4.0, pillW, 4.8, 1.0, 1.0, 'F');
    doc.setTextColor(255, 255, 255);
    putText(pillLabel, margin + 6.5 + pillW / 2, y + 7.2, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(148, 163, 184);
    const audienceText = splitLines(
      'Prepared for Prescribing Physician, Pharmacist & Care Team',
      contentWidth - pillW - 68
    );
    putText(audienceText[0] || '', margin + 9.5 + pillW, y + 7.2);

    // Main title
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12.2);
    doc.setTextColor(255, 255, 255);
    putText(coverTitleLines, margin + 6.5, y + titleStartOffset + 3.2);

    // Bottom subtitle
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.4);
    doc.setTextColor(148, 163, 184);
    putText(coverSubLines, margin + 6.5, y + titleStartOffset + 3.2 + titleBlockH + 1.0);

    // Right metadata block
    const dateVal = sanitizePdfText(packet.generatedDate || new Date().toLocaleDateString());
    const mrnVal = sanitizePdfText(patient?.mrn || packet.patientProfile?.mrn || 'Not Assigned');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.2);
    doc.setTextColor(94, 234, 212); // teal-300
    putText('EVALUATION DATE', pageWidth - margin - 5.5, y + 7.0, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(241, 245, 249);
    putText(splitLines(dateVal, metaColW)[0] || dateVal, pageWidth - margin - 5.5, y + 11.0, { align: 'right' });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.2);
    doc.setTextColor(94, 234, 212);
    putText('RECORD REFERENCE', pageWidth - margin - 5.5, y + 16.5, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.6);
    doc.setTextColor(203, 213, 225);
    putText(splitLines(mrnVal, metaColW)[0] || mrnVal, pageWidth - margin - 5.5, y + 20.5, { align: 'right' });

    y += bannerH + 4;

    // =========================================================================
    // 2. PATIENT SUMMARY STRIP (& HEPATIC CYP PROFILE WHEN DNA PROVIDED)
    // =========================================================================
    const showCypStrip = hasGeneticData && cypTiles.length > 0;
    const tileRows = cypTiles.length > 3 ? 2 : 1;
    const summaryBoxHeight = !showCypStrip ? 16 : tileRows === 2 ? 45 : 33.5;

    ensureSpace(summaryBoxHeight + 4);
    doc.setFillColor(...SURFACE_SOFT);
    doc.roundedRect(margin, y, contentWidth, summaryBoxHeight, 2, 2, 'F');
    doc.setDrawColor(...BORDER_SUBTLE);
    doc.setLineWidth(0.3);
    doc.roundedRect(margin, y, contentWidth, summaryBoxHeight, 2, 2, 'S');

    // Subtle vertical dividers between the 4 summary columns
    const colOffsets = [0, 47, 94, 141];
    doc.setDrawColor(...BORDER_SUBTLE);
    doc.setLineWidth(0.2);
    for (let c = 1; c < colOffsets.length; c++) {
      doc.line(margin + colOffsets[c], y + 3, margin + colOffsets[c], y + 13);
    }

    // Labels
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(...INK_MUTED);
    putText('PATIENT IDENTIFIER', margin + 4, y + 5.6);
    putText('DEMOGRAPHICS', margin + 50, y + 5.6);
    putText('PRIMARY INDICATION', margin + 97, y + 5.6);
    putText('EVALUATED REGIMEN', margin + 144, y + 5.6);

    // Values
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...INK_PRIMARY);
    const ptNameLine = splitLines(
      patient?.name || packet.patientProfile?.name || 'Verified Patient Record',
      41
    );
    putText(ptNameLine[0] || 'Verified Patient Record', margin + 4, y + 10.6);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(...INK_SECONDARY);
    const ageVal = patient?.age || packet.patientProfile?.age;
    const genderVal = patient?.gender || packet.patientProfile?.gender;
    const dobVal = patient?.dateOfBirth || packet.patientProfile?.dateOfBirth;
    const dobText = dobVal
      ? `${dobVal}${ageVal ? ` (${ageVal}y${genderVal ? ', ' + genderVal : ''})` : ''}`
      : `${ageVal ? `${ageVal} yrs` : 'Not specified'}${genderVal ? ', ' + genderVal : ''}`;
    putText(splitLines(dobText, 41)[0] || 'Not specified', margin + 50, y + 10.6);

    const diagText = splitLines(medicalHistory || 'Not documented', 41);
    putText(diagText[0] || 'Not documented', margin + 97, y + 10.6);

    const medNoun = safeMeds.length === 1 ? 'medication' : 'medications';
    const allWarningsOnly = redFlagCards.length > 0 && redFlagCards.every((c) => c.isWarningOnly);
    const contraindicatedCardsCount = redFlagCards.filter((c) => c.isContraindicatedBadge).length;
    const hasHighCrimson = redFlagCards.some(
      (c) => c.isContraindicatedBadge || (!c.isWarningOnly && (c.riskScore >= 7 || c.hasBlockedMetabolicPathway))
    );
    const regimenSummary =
      redFlagCards.length > 0
        ? contraindicatedCardsCount > 0
          ? `${safeMeds.length} meds (${contraindicatedCardsCount} contraindicated)`
          : allWarningsOnly
            ? `${safeMeds.length} ${medNoun} (${redFlagCards.length} warning${redFlagCards.length === 1 ? '' : 's'})`
            : `${safeMeds.length} ${medNoun} (${redFlagCards.length} flagged)`
        : `${safeMeds.length} ${medNoun} reviewed`;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(contraindicatedCardsCount > 0 ? 7.3 : 8.0);
    if (redFlagCards.length > 0) {
      doc.setTextColor(...(hasHighCrimson ? CRIMSON : AMBER));
    } else {
      doc.setTextColor(...EMERALD);
    }
    putText(splitLines(regimenSummary, 44)[0] || regimenSummary, margin + 144, y + 10.6);

    // Row 2: Hepatic CYP Metabolism Summary Strip (ONLY when pharmacogenomic data is present)
    if (showCypStrip) {
      doc.setDrawColor(...BORDER_SUBTLE);
      doc.line(margin + 4, y + 14.5, pageWidth - margin - 4, y + 14.5);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      doc.setTextColor(...TEAL_DARK);
      putText('HEPATIC CYP METABOLISM PROFILE (DNA GENOTYPING)', margin + 4, y + 18.8);

      const colW = (contentWidth - 8) / 3;
      const visibleTiles = cypTiles.slice(0, 6);
      visibleTiles.forEach((tile, idx) => {
        const row = Math.floor(idx / 3);
        const col = idx % 3;
        const tileX = margin + 4 + colW * col;
        const tileY = y + 20.8 + row * 11.2;

        doc.setFillColor(255, 255, 255);
        doc.setDrawColor(...(tile.isDefective ? CRIMSON_BORDER : BORDER_SUBTLE));
        doc.setLineWidth(0.25);
        doc.roundedRect(tileX, tileY, colW - 2.2, 9.6, 1.2, 1.2, 'FD');

        // Left status indicator bar inside tile
        doc.setFillColor(...(tile.isDefective ? CRIMSON : TEAL_DARK));
        doc.roundedRect(tileX, tileY, 1.3, 9.6, 0.5, 0.5, 'F');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.2);
        doc.setTextColor(...(tile.isDefective ? CRIMSON_DARK : INK_PRIMARY));
        const topLine = tile.genotype ? `${tile.gene}: ${tile.genotype}` : tile.gene;
        putText(splitLines(topLine, colW - 7)[0] || topLine, tileX + 3.2, tileY + 4.0);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.4);
        doc.setTextColor(...(tile.isDefective ? CRIMSON : INK_MUTED));
        putText(
          splitLines(tile.phenotype || 'Documented locus', colW - 7)[0] || '',
          tileX + 3.2,
          tileY + 7.7
        );
      });
    }

    y += summaryBoxHeight + 4.5;

    // =========================================================================
    // 3. CLINICAL CONTEXT BRIEFING (CONCISE, MEDICATION-AWARE, POLISHED)
    // =========================================================================
    const briefBadgeText = hasGeneticData
      ? 'PHARMACOKINETIC & SAFETY CONTEXT'
      : 'MEDICATION SAFETY CONTEXT';
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.8);
    const briefBadgeW = Math.min(measureWidth(briefBadgeText) + 6, 62);
    const briefBadgeX = pageWidth - margin - 4.5 - briefBadgeW;

    const briefHeading = hasCnsOrPsychiatricMed
      ? 'PHYSICIAN BRIEFING: DISTINGUISHING DRUG EFFECTS FROM SYMPTOMS'
      : 'PHYSICIAN BRIEFING: CLINICAL SAFETY & SURVEILLANCE CONTEXT';

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    const briefHeadingMaxW = Math.max(60, contentWidth - briefBadgeW - 16);
    const briefHeadingLines = splitLines(briefHeading, briefHeadingMaxW);
    const briefHeaderH = Math.max(6.5, briefHeadingLines.length * 3.8 + 1.2);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.3);
    const briefingText = hasGeneticData
      ? hasCnsOrPsychiatricMed
        ? "Emerging motor restlessness, agitation, insomnia, or behavioral changes are frequently mistaken for progression of an underlying disorder. Pharmacogenetic testing combined with multi-national FDA adverse-event surveillance provides objective pharmacokinetic context to evaluate medication-induced toxicity."
        : "Unexpected side effects or dose intolerance can stem from altered hepatic enzyme clearance rather than baseline disease progression. Pharmacogenetic genotyping paired with FDA pharmacovigilance data provides objective clinical context for dose adjustment or alternative selection."
      : hasCnsOrPsychiatricMed
        ? "Emerging motor restlessness, agitation, insomnia, or mood shifts are frequently attributed to an underlying condition. Multi-national FDA adverse-event surveillance and drug-interaction screening provide objective safety context to evaluate whether symptoms may reflect medication-related adverse effects."
        : "Adverse medication reactions can closely mimic new or worsening medical symptoms. Independent FDA pharmacovigilance disproportionality data and drug-interaction screening provide objective safety context to inform prescribing and monitoring decisions.";
    const bLines = splitLines(briefingText, contentWidth - 10);

    const pillarW = (contentWidth - 13) / 2;
    const pillarTextW = pillarW - 6;

    const pillarDefs = [
      {
        num: '1',
        title: hasGeneticData
          ? 'Drug-Specific Pharmacokinetics & Transporters'
          : 'Spontaneous Reporting Signals (FDA FAERS)',
        body: hasGeneticData
          ? 'Genetic variants affect active parent drugs, prodrug bioactivation (e.g., clopidogrel, codeine), and hepatic uptake transporters (SLCO1B1) differently. Interpretations follow versioned CPIC guidelines and FDA labeling.'
          : 'Proportional Reporting Ratios (PRR) and ROR measure disproportionality within submitted FDA FAERS reports (1.0x = comparator baseline). They are NOT incidence rates, do NOT adjust for prescription exposure, and NEVER alone establish a contraindication.',
      },
      {
        num: '2',
        title: hasGeneticData
          ? 'Phenoconversion & Co-Prescribing'
          : 'Drug-Drug Interactions & Polypharmacy',
        body: hasGeneticData
          ? 'Co-prescribing strong enzyme inhibitors alongside substrates of compromised pathways can shut down backup elimination routes via phenoconversion, elevating systemic exposure.'
          : 'Co-prescribed medications can interact pharmacokinetically or pharmacodynamically, compounding side-effect burden. Reviewing the full regimen helps distinguish additive drug effects from clinical decline.',
      },
      {
        num: '3',
        title: hasCnsOrPsychiatricMed
          ? 'Akathisia & Paradoxical Reaction Risk'
          : 'Recognizing Drug-Induced Adverse Effects',
        body: hasCnsOrPsychiatricMed
          ? 'Inner restlessness, pacing, insomnia, or bruxism may represent drug-induced akathisia or neuropsychiatric intolerance. Escalating dosage when akathisia is mistaken for anxiety can worsen adverse reactions.'
          : 'New muscle pain, fatigue, organ lab abnormalities, or intolerance may reflect dose-dependent adverse drug reactions. Evaluating timing relative to medication starts or dose changes helps prevent prescribing cascades.',
      },
      {
        num: '4',
        title: hasGeneticData
          ? 'CPIC Level A & Regulatory Surveillance'
          : 'Multi-National Surveillance & FDA Labels',
        body: hasGeneticData
          ? 'CPIC Level A clinical guidelines provide actionable dose-reduction or alternative-drug guidance, complemented by openFDA FAERS, Health Canada Vigilance, and PMDA Japan surveillance data.'
          : 'Independent regulatory databases (openFDA FAERS, Health Canada Vigilance, PMDA Japan) alongside official FDA prescribing information boxed warnings support evidence-based risk-benefit discussions.',
      },
    ];

    const measuredPillars = pillarDefs.map((p) => {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      const tLines = splitLines(p.title, pillarTextW - 5.5);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      const bodyLines = splitLines(p.body, pillarTextW);
      const cardH = Math.max(18.5, 4.2 + tLines.length * 3.3 + 1.0 + bodyLines.length * 2.95 + 2.4);
      return { num: p.num, tLines, bodyLines, cardH };
    });

    const row1H = Math.max(measuredPillars[0].cardH, measuredPillars[1].cardH);
    const row2H = Math.max(measuredPillars[2].cardH, measuredPillars[3].cardH);
    const introOffset = 4.2 + briefHeaderH + 1.4;
    const pillarsStartOffset = introOffset + bLines.length * 3.35 + 2.4;
    const totalBriefBoxH = pillarsStartOffset + row1H + 2.5 + row2H + 4.2;

    ensureSpace(totalBriefBoxH + 4);
    // Clean refined briefing container
    doc.setFillColor(250, 250, 249); // warm stone-50
    doc.setDrawColor(...BORDER_SUBTLE);
    doc.setLineWidth(0.35);
    doc.roundedRect(margin, y, contentWidth, totalBriefBoxH, 2, 2, 'FD');
    // Left amber/teal accent strip
    doc.setFillColor(...(hasCnsOrPsychiatricMed ? AMBER : TEAL_DARK));
    doc.roundedRect(margin, y, 2.0, totalBriefBoxH, 1.0, 1.0, 'F');

    // Heading
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...INK_PRIMARY);
    putText(briefHeadingLines, margin + 5.5, y + 7.2);

    // Subtle pill badge on right
    doc.setFillColor(...(hasCnsOrPsychiatricMed ? AMBER_BG : TEAL_LIGHT_BG));
    doc.setDrawColor(...(hasCnsOrPsychiatricMed ? AMBER_BORDER : TEAL_BORDER));
    doc.setLineWidth(0.25);
    doc.roundedRect(briefBadgeX, y + 4.0, briefBadgeW, 4.8, 1.0, 1.0, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.8);
    doc.setTextColor(...(hasCnsOrPsychiatricMed ? AMBER_DARK : TEAL_DARK));
    putText(briefBadgeText, briefBadgeX + briefBadgeW / 2, y + 7.2, { align: 'center' });

    // Intro text
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.3);
    doc.setTextColor(...INK_SECONDARY);
    putText(bLines, margin + 5.5, y + introOffset + 2.4);

    // 4 Pillars (2x2 clean white cards with circular number chips)
    const pY1 = y + pillarsStartOffset;
    const pY2 = pY1 + row1H + 2.5;
    const pillarPositions = [
      { x: margin + 5.5, yPos: pY1, h: row1H },
      { x: margin + 8.5 + pillarW, yPos: pY1, h: row1H },
      { x: margin + 5.5, yPos: pY2, h: row2H },
      { x: margin + 8.5 + pillarW, yPos: pY2, h: row2H },
    ];

    measuredPillars.forEach((mp, idx) => {
      const pos = pillarPositions[idx];
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(...BORDER_SUBTLE);
      doc.setLineWidth(0.25);
      doc.roundedRect(pos.x, pos.yPos, pillarW, pos.h, 1.5, 1.5, 'FD');

      // Numbered circle badge
      doc.setFillColor(...TEAL_LIGHT_BG);
      doc.setDrawColor(...TEAL_BORDER);
      doc.setLineWidth(0.2);
      doc.circle(pos.x + 4.5, pos.yPos + 4.2, 2.0, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.2);
      doc.setTextColor(...TEAL_DARK);
      putText(mp.num, pos.x + 4.5, pos.yPos + 4.9, { align: 'center' });

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      doc.setTextColor(...INK_PRIMARY);
      putText(mp.tLines, pos.x + 8.0, pos.yPos + 4.8);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(...INK_MUTED);
      putText(mp.bodyLines, pos.x + 3.0, pos.yPos + 5.0 + mp.tLines.length * 3.3 + 0.6);
    });

    y += totalBriefBoxH + 5;

    // =========================================================================
    // 3B. SEPARATED CLINICAL EVIDENCE SUMMARY (SAFETY CLASSIFICATION + CATEGORIES)
    // =========================================================================
    const evSummary = data.clinicalEvidenceSummary;
    const confirmedAdrs: ConfirmedAdverseReactionRecord[] = (
      data.confirmedAdverseReactions ??
      evSummary?.confirmedAdverseReactions ??
      packet.confirmedAdverseReactions ??
      []
    ).filter((adr) => Boolean(adr && adr.confirmed === true));

    const hasCyp450VariationForPdf =
      typeof data.hasCyp450GeneticVariation === 'boolean'
        ? data.hasCyp450GeneticVariation
        : hasGeneticData &&
          ((packet.laboratoryFindings || []).some((lf) =>
            hasAlteredCyp450Phenotype(lf.gene, lf.phenotype)
          ) ||
            (data.dnaFindings || []).some((df) =>
              hasAlteredCyp450Phenotype(df.gene, df.phenotype)
            ));

    const tierReport: ClinicalTierClassificationReport | null =
      data.clinicalTierReport ??
      (evSummary
        ? buildClinicalTierClassification({
            medications: safeMeds.map((m) => ({
              name: m.name,
              genericName: m.genericName,
              dosage: m.dose,
              status: (m as any).status,
              indication: m.indication,
            })),
            evidenceSummary: evSummary,
            hasUploadedGeneticData: hasGeneticData,
            confirmedAdverseReactions: confirmedAdrs,
          })
        : null);

    // Helper: crisp red-bordered caution triangle + "Multiple Serious Risks" badge (matches dashboard)
    const drawMultipleSeriousRisksBadge = (x: number, yTop: number): number => {
      const label = 'Multiple Serious Risks';
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5.8);
      const badgeW = measureWidth(label) + 7.2;
      const badgeH = 4.6;
      doc.setFillColor(254, 242, 242);
      doc.setDrawColor(239, 68, 68);
      doc.setLineWidth(0.35);
      doc.roundedRect(x, yTop, badgeW, badgeH, 1.0, 1.0, 'FD');

      // Mini caution triangle
      const tx = x + 2.6;
      const tyTop = yTop + 0.9;
      const tyBot = yTop + 3.6;
      doc.setDrawColor(220, 38, 38);
      doc.setFillColor(255, 255, 255);
      doc.setLineWidth(0.35);
      doc.triangle(tx, tyTop, tx - 1.5, tyBot, tx + 1.5, tyBot, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(4.5);
      doc.setTextColor(15, 23, 42);
      putText('!', tx, tyBot - 0.5, { align: 'center' });

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5.8);
      doc.setTextColor(185, 28, 28);
      putText(label, x + 5.2, yTop + 3.1);
      return badgeW;
    };

    if (tierReport && tierReport.medications.length > 0) {
      ensureSpace(46);
      drawSectionHeader(
        '5-TIER EVIDENCE CLASSIFICATION & HIGH-PRIORITY SAFETY ALERTS (DASHBOARD PARITY)',
        'RED Formal Contraindication · Red HIGH-PRIORITY SAFETY ALERT (converging risks, not formal contraindication) · ORANGE Actionable Warning/ADR · YELLOW Surveillance/Research · GRAY Missing/Conflicting · GREEN No Conflict in Coverage (NOT a guarantee of safety)'
      );

      const tColW = (contentWidth - 10) / 6;
      const tierStrip: Array<{
        key: 'RED' | 'HIGH_PRIORITY_ALERT' | 'ORANGE' | 'YELLOW' | 'GRAY' | 'GREEN';
        label: string;
        count: number;
        sub: string;
        accent: RgbColor;
      }> = [
        {
          key: 'RED',
          label: 'RED · CONTRA.',
          count: tierReport.tierCounts.RED,
          sub: 'Formal contra.',
          accent: CRIMSON_DARK,
        },
        {
          key: 'HIGH_PRIORITY_ALERT',
          label: 'HIGH-PRIORITY',
          count: tierReport.tierCounts.HIGH_PRIORITY_ALERT,
          sub: 'Safety Alert',
          accent: [220, 38, 38],
        },
        {
          key: 'ORANGE',
          label: 'ORANGE · ACTION',
          count: tierReport.tierCounts.ORANGE,
          sub: 'Warning / ADR',
          accent: [194, 65, 12],
        },
        {
          key: 'YELLOW',
          label: 'YELLOW · SIGNAL',
          count: tierReport.tierCounts.YELLOW,
          sub: 'Not contraind.',
          accent: AMBER,
        },
        {
          key: 'GRAY',
          label: 'GRAY · GAPS',
          count: tierReport.tierCounts.GRAY,
          sub: 'Untested/confl.',
          accent: [71, 85, 105],
        },
        {
          key: 'GREEN',
          label: 'GREEN · COVERAGE',
          count: tierReport.tierCounts.GREEN,
          sub: 'Not safety guar.',
          accent: EMERALD,
        },
      ];

      tierStrip.forEach((item, idx) => {
        const bx = margin + idx * (tColW + 2);
        doc.setFillColor(
          ...(item.key === 'HIGH_PRIORITY_ALERT' && item.count > 0
            ? ([254, 242, 242] as RgbColor)
            : ([248, 250, 252] as RgbColor))
        );
        doc.setDrawColor(...(item.key === 'HIGH_PRIORITY_ALERT' ? ([239, 68, 68] as RgbColor) : BORDER_SUBTLE));
        doc.setLineWidth(item.key === 'HIGH_PRIORITY_ALERT' ? 0.45 : 0.25);
        doc.roundedRect(bx, y, tColW, 15.5, 1.3, 1.3, 'FD');

        doc.setFillColor(...item.accent);
        doc.roundedRect(bx, y, tColW, 1.6, 0.6, 0.6, 'F');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(5.0);
        doc.setTextColor(...item.accent);
        putText(item.label, bx + 1.8, y + 5.2);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.2);
        doc.setTextColor(...INK_PRIMARY);
        putText(String(item.count), bx + 1.8, y + 10.6);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(5.1);
        doc.setTextColor(...INK_MUTED);
        putText(item.sub, bx + 1.8, y + 14.0);
      });
      y += 18.5;

      // Per-medication identical classification & explainable findings parity block
      for (const medTier of tierReport.medications) {
        const matchedMed = safeMeds.find(
          (m) =>
            normalizeDrugGenericKey(m.genericName || m.name) === medTier.activeIngredient ||
            m.name.toLowerCase() === medTier.drugName.toLowerCase()
        );
        const matchedCard = redFlagCards.find(
          (c) =>
            normalizeDrugGenericKey(c.genericName || c.name) === medTier.activeIngredient ||
            c.name.toLowerCase() === medTier.drugName.toLowerCase()
        );
        const medRiskScore = calculateMedicationRiskScore({
          medicationName: medTier.drugName,
          prrValue: matchedCard?.prrValue ?? null,
          hasHighPrr: Boolean(
            (evSummary?.statisticalPharmacovigilanceSignals || []).some(
              (s) => s.genericKey === medTier.activeIngredient
            ) || matchedCard?.prrValue
          ),
          hasBoxedWarning: Boolean(
            (evSummary?.fdaLabelingWarnings || []).some(
              (w) => w.genericKey === medTier.activeIngredient && w.warningType === 'FDA Boxed Warning'
            ) || matchedCard?.boxedWarningSummary
          ),
          hasMetabolizerDefect: Boolean(
            hasGeneticData &&
              (evSummary?.actionablePharmacogenomicGuidance || []).some(
                (g) => g.genericKey === medTier.activeIngredient && g.isActionable
              )
          ),
          hasGeneticData,
          hasCyp450GeneticVariation: hasCyp450VariationForPdf,
          interactionSeverities: matchedMed
            ? this.getMatchingInteractionSeverities(matchedMed.name, matchedMed.genericName, safeInteractions)
            : [],
        });

        const accentForTier: RgbColor =
          medTier.highestTier === 'RED'
            ? CRIMSON_DARK
            : medTier.highestTier === 'HIGH_PRIORITY_ALERT'
              ? [220, 38, 38]
              : medTier.highestTier === 'ORANGE'
                ? [194, 65, 12]
                : medTier.highestTier === 'YELLOW'
                  ? AMBER
                  : medTier.highestTier === 'GRAY'
                    ? [71, 85, 105]
                    : EMERALD;

        const badgeLabelText =
          medTier.highestTier === 'HIGH_PRIORITY_ALERT'
            ? 'HIGH-PRIORITY SAFETY ALERT'
            : medTier.highestTier === 'RED'
              ? 'RED · FORMAL CONTRAINDICATION'
              : `${medTier.highestTier} · ${medTier.tierShortLabel.toUpperCase()}`;

        const summaryLines: string[] = [];
        for (const f of medTier.findings.slice(0, 4)) {
          summaryLines.push(`[${f.tierLabel}] (${f.evidenceType}) ${f.exactFinding} Source: ${f.sourceAndVersion}. Limitations: ${f.limitations}`);
        }
        if (medTier.independentResearchCitations && medTier.independentResearchCitations.length > 0) {
          for (const cit of medTier.independentResearchCitations.slice(0, 2)) {
            summaryLines.push(
              `Independent Research: ${cit.citation} (${cit.studyType}${cit.pmidOrDoi ? `; ${cit.pmidOrDoi}` : ''}). Finding: ${cit.keyFinding} Limitations: ${cit.limitations}`
            );
          }
        }

        const innerW = contentWidth - 10;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.5);
        const wrappedLines = summaryLines.map((line) => splitLines(line, innerW - 3));
        const boxH =
          9.5 +
          wrappedLines.reduce((sum, l) => sum + l.length * 3.0 + 1.3, 0) +
          2.2;

        ensureSpace(boxH + 3.0);
        doc.setFillColor(
          ...(medTier.highestTier === 'HIGH_PRIORITY_ALERT' || medTier.highestTier === 'RED'
            ? ([255, 250, 250] as RgbColor)
            : ([255, 255, 255] as RgbColor))
        );
        doc.setDrawColor(...accentForTier);
        doc.setLineWidth(medTier.highestTier === 'HIGH_PRIORITY_ALERT' || medTier.highestTier === 'RED' ? 0.5 : 0.3);
        doc.roundedRect(margin, y, contentWidth, boxH, 1.4, 1.4, 'FD');
        doc.setFillColor(...accentForTier);
        doc.roundedRect(margin, y, 1.8, boxH, 0.7, 0.7, 'F');

        // Header line: Badge + Drug Name + optional "Multiple Serious Risks" caution badge
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(5.8);
        const pillW = Math.min(measureWidth(badgeLabelText) + 4.5, 56);
        doc.setFillColor(...accentForTier);
        doc.roundedRect(margin + 4.0, y + 2.2, pillW, 4.6, 0.9, 0.9, 'F');
        doc.setTextColor(255, 255, 255);
        putText(badgeLabelText, margin + 4.0 + pillW / 2, y + 5.3, { align: 'center' });

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.6);
        doc.setTextColor(...INK_PRIMARY);
        const drugTitleX = margin + 4.0 + pillW + 2.8;
        putText(medTier.drugName, drugTitleX, y + 5.5);
        const titleW = measureWidth(medTier.drugName);

        if (medRiskScore.hasMultipleSeriousRisks) {
          const badgeX = drugTitleX + titleW + 3.0;
          if (badgeX + 34 < pageWidth - margin) {
            drawMultipleSeriousRisksBadge(badgeX, y + 2.2);
          }
        }

        let cy = y + 9.8;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.5);
        for (const lines of wrappedLines) {
          doc.setFillColor(...accentForTier);
          doc.circle(margin + 5.4, cy - 0.9, 0.48, 'F');
          doc.setTextColor(...INK_SECONDARY);
          putText(lines, margin + 7.4, cy);
          cy += lines.length * 3.0 + 1.3;
        }
        y += boxH + 2.6;
      }

      if (confirmedAdrs.length > 0) {
        const adrInnerW = contentWidth - 10;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.6);
        const adrRows = confirmedAdrs.map((adr) =>
          splitLines(
            `[${adr.severity.toUpperCase()}] ${adr.drugName}${adr.drugClass ? ` (${adr.drugClass})` : ''}: ${adr.reaction}${adr.sourceDocumentName ? ` — Source: ${adr.sourceDocumentName}` : ''}`,
            adrInnerW - 3
          )
        );
        const adrBoxH = 6.2 + adrRows.reduce((sum, l) => sum + l.length * 3.1 + 1.4, 0) + 2.0;
        ensureSpace(adrBoxH + 3.5);
        doc.setFillColor(254, 242, 242);
        doc.setDrawColor(239, 68, 68);
        doc.setLineWidth(0.35);
        doc.roundedRect(margin, y, contentWidth, adrBoxH, 1.4, 1.4, 'FD');
        doc.setFillColor(220, 38, 38);
        doc.roundedRect(margin, y, 1.8, adrBoxH, 0.7, 0.7, 'F');

        let ay = y + 4.4;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.0);
        doc.setTextColor(153, 27, 27);
        putText(`CONFIRMED PRIOR ADVERSE REACTION HISTORY FROM MEDICAL RECORDS (${confirmedAdrs.length})`, margin + 4.8, ay);
        ay += 3.8;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.6);
        for (const lines of adrRows) {
          doc.setFillColor(220, 38, 38);
          doc.circle(margin + 5.8, ay - 0.9, 0.5, 'F');
          doc.setTextColor(...INK_SECONDARY);
          putText(lines, margin + 8.0, ay);
          ay += lines.length * 3.1 + 1.4;
        }
        y += adrBoxH + 3.0;
      }
    }

    if (evSummary) {
      ensureSpace(44);
      drawSectionHeader(
        'SEPARATED CLINICAL EVIDENCE SUMMARY (5 EVIDENCE CATEGORIES)',
        'Identical evidence stratification as the screening dashboard: established DDIs, actionable guidance, FDA labeling, statistical FAERS signals, and unknown/insufficient data'
      );

      // Compact 5-column KPI strip
      const kpiW = (contentWidth - 8) / 5;
      const kpiItems = [
        {
          label: '1. DRUG INTERACTIONS',
          count: String(evSummary.establishedDrugInteractions.length),
          sub: `${evSummary.counts.establishedDdiContraindications} contra / ${evSummary.counts.establishedDdiWarningsPrecautions} warn`,
        },
        {
          label: hasGeneticData ? '2. ACTIONABLE PGX' : '2. CLINICAL GUIDANCE',
          count: String(hasGeneticData ? evSummary.counts.actionablePgx : 0),
          sub: hasGeneticData ? `${evSummary.counts.normalPgxControls} normal control` : 'No DNA uploaded',
        },
        {
          label: '3. FDA LABEL WARNINGS',
          count: String(evSummary.counts.fdaLabelingWarnings),
          sub: 'Boxed / precautions',
        },
        {
          label: '4. FAERS SIGNALS',
          count: String(evSummary.counts.statisticalSignals),
          sub: 'Statistical only',
        },
        {
          label: '5. UNKNOWN / GAPS',
          count: String(
            hasGeneticData
              ? evSummary.counts.unknownOrInsufficient
              : evSummary.unknownOrInsufficientInformation.filter(
                (u) => u.reasonType === 'unavailable_faers_data'
              ).length
          ),
          sub: 'Insufficient info',
        },
      ];

      ensureSpace(19);
      kpiItems.forEach((k, idx) => {
        const kx = margin + idx * (kpiW + 2);
        doc.setFillColor(...SURFACE_SOFT);
        doc.setDrawColor(...BORDER_SUBTLE);
        doc.setLineWidth(0.25);
        doc.roundedRect(kx, y, kpiW, 14.5, 1.2, 1.2, 'FD');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(5.5);
        doc.setTextColor(...INK_MUTED);
        putText(splitLines(k.label, kpiW - 3)[0] || k.label, kx + 2, y + 3.8);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10.0);
        doc.setTextColor(...INK_PRIMARY);
        putText(k.count, kx + 2, y + 9.2);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(5.7);
        doc.setTextColor(...INK_MUTED);
        putText(splitLines(k.sub, kpiW - 3)[0] || k.sub, kx + 2, y + 12.8);
      });
      y += 18;

      const renderEvidenceSubBlock = (
        heading: string,
        rows: string[],
        accent: RgbColor,
        bg: RgbColor,
        border: RgbColor
      ): void => {
        if (rows.length === 0) return;
        const innerW = contentWidth - 10;
        const wrappedRows = rows.map((r) => {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(6.8);
          return splitLines(r, innerW - 4);
        });
        const boxH =
          5.6 +
          wrappedRows.reduce((sum, lines) => sum + lines.length * 3.15 + 1.5, 0) +
          2.2;
        ensureSpace(boxH + 3.5);
        doc.setFillColor(...bg);
        doc.setDrawColor(...border);
        doc.setLineWidth(0.3);
        doc.roundedRect(margin, y, contentWidth, boxH, 1.5, 1.5, 'FD');
        doc.setFillColor(...accent);
        doc.roundedRect(margin, y, 1.8, boxH, 0.8, 0.8, 'F');

        let by = y + 4.4;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.1);
        doc.setTextColor(...INK_PRIMARY);
        putText(heading, margin + 4.8, by);
        by += 3.8;

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.8);
        for (const lines of wrappedRows) {
          doc.setFillColor(...accent);
          doc.circle(margin + 5.8, by - 1.0, 0.55, 'F');
          doc.setTextColor(...INK_SECONDARY);
          putText(lines, margin + 8.0, by);
          by += lines.length * 3.15 + 1.5;
        }
        y += boxH + 3.0;
      };

      // Category 1: Established Drug-Drug Interactions
      renderEvidenceSubBlock(
        `CATEGORY 1: ESTABLISHED DRUG-DRUG INTERACTIONS (${evSummary.establishedDrugInteractions.length})`,
        evSummary.establishedDrugInteractions.map(
          (d) =>
            `[${d.classificationLabel.toUpperCase()}] ${d.drugA} + ${d.drugB} - ${d.title}. Mechanism: ${d.mechanism} Action: ${d.recommendedAction} Citation: ${d.evidenceCitation}`
        ),
        evSummary.counts.establishedDdiContraindications > 0 ? CRIMSON : AMBER,
        evSummary.counts.establishedDdiContraindications > 0 ? CRIMSON_BG : AMBER_BG,
        evSummary.counts.establishedDdiContraindications > 0 ? CRIMSON_BORDER : AMBER_BORDER
      );

      // Category 2: Actionable Pharmacogenomic Guidance (strictly gated on hasGeneticData)
      if (hasGeneticData) {
        renderEvidenceSubBlock(
          `CATEGORY 2: ACTIONABLE PHARMACOGENOMIC GUIDANCE (${evSummary.actionablePharmacogenomicGuidance.length})`,
          evSummary.actionablePharmacogenomicGuidance.map(
            (g) =>
              `${g.medicationName} | ${g.guidelineVersion} | ${g.geneRoleLabel}: ${g.gene} (${g.phenotype}${g.genotype && g.genotype !== 'Not Tested' ? ', ' + g.genotype : ''}) [${g.actionBadgeLabel}] - ${g.mechanismSummary} ${g.clinicalImplications} Guidance: ${g.prescribingGuidance} Evidence: ${g.guidelineCitation}; ${g.fdaLabelReference}`
          ),
          TEAL_DARK,
          TEAL_LIGHT_BG,
          TEAL_BORDER
        );

        if (evSummary.normalPharmacogenomicControls.length > 0) {
          renderEvidenceSubBlock(
            `NORMAL PHARMACOGENOMIC CONTROLS (${evSummary.normalPharmacogenomicControls.length})`,
            evSummary.normalPharmacogenomicControls.map(
              (g) =>
                `${g.medicationName} | ${g.geneRoleLabel}: ${g.gene} (${g.phenotype}${g.genotype && g.genotype !== 'Not Tested' ? ', ' + g.genotype : ''}) - ${g.prescribingGuidance} Citation: ${g.guidelineCitation} (${g.guidelineVersion})`
            ),
            EMERALD,
            [240, 253, 244],
            [187, 247, 208]
          );
        }
      }

      // Category 3: FDA Labeling Warnings
      renderEvidenceSubBlock(
        `CATEGORY 3: FDA LABELING WARNINGS (${evSummary.fdaLabelingWarnings.length})`,
        evSummary.fdaLabelingWarnings.map(
          (w) => `${w.medicationName} [${w.warningType}]: ${w.summary} Citation: ${w.sourceCitation}`
        ),
        AMBER,
        AMBER_BG,
        AMBER_BORDER
      );

      // Category 4: Statistical Pharmacovigilance Signals (with full 2x2 disclosure)
      renderEvidenceSubBlock(
        `CATEGORY 4: STATISTICAL PHARMACOVIGILANCE SIGNALS (${evSummary.statisticalPharmacovigilanceSignals.length})`,
        evSummary.statisticalPharmacovigilanceSignals.map((s) => {
          const ct = s.disclosure.contingencyTable;
          const ctText = ct
            ? `2x2 Counts: a=${ct.a}, b=${ct.b}, c=${ct.c}, d=${ct.d} (Target N=${ct.targetTotal}; Comparator N=${ct.comparatorTotal}).`
            : '';
          const rorPart = s.ror !== null ? ` ROR=${s.ror.toFixed(2)}x.` : '';
          const chiPart = s.chiSquare !== null ? ` Yates Chi-sq=${s.chiSquare.toFixed(1)}.` : '';
          return `${s.medicationName} [${s.provenanceLabel}]: PRR=${s.prr.toFixed(2)}x${chiPart}${rorPart} ${ctText} Adverse Event Definition: ${s.disclosure.adverseEventDefinition}. Data Period: ${s.disclosure.dataPeriod}. Comparator: ${s.disclosure.comparatorDefinition}. Suspect-Drug Criteria: ${s.disclosure.suspectDrugCriteria}. Method: ${s.disclosure.calculationMethod}. Guardrail: ${s.disclosure.interpretationGuardrail}`;
        }),
        AMBER,
        AMBER_BG,
        AMBER_BORDER
      );

      // Category 5: Unknown or Insufficient Information
      const visibleUnknowns = hasGeneticData
        ? evSummary.unknownOrInsufficientInformation
        : evSummary.unknownOrInsufficientInformation.filter(
          (u) => u.reasonType === 'unavailable_faers_data'
        );
      renderEvidenceSubBlock(
        `CATEGORY 5: UNKNOWN OR INSUFFICIENT INFORMATION (${visibleUnknowns.length})`,
        visibleUnknowns.map((u) => `${u.title}: ${u.detail} Recommended next step: ${u.recommendedAction}`),
        INK_MUTED,
        SURFACE_SOFT,
        BORDER_SUBTLE
      );
    }

    // =========================================================================
    // 4. ELEVATED-RISK PRESCRIPTIONS (EXECUTIVE CARDS WITH 1-10 RISK METER)
    // =========================================================================
    // Keep section header glued to its first card (or empty-state banner)
    ensureSpace(redFlagCards.length > 0 ? 86 : 28);
    drawSectionHeader(
      `ELEVATED-RISK PRESCRIPTIONS (${redFlagCards.length}): RISK SCORES (1-10) & CLINICAL EVIDENCE`,
      'Prescribing risk scale: 1 = Lowest Risk, 10 = Highest Risk  \u00B7  Review elevated scores with prescribing physician'
    );

    if (redFlagCards.length === 0) {
      ensureSpace(14);
      doc.setFillColor(240, 253, 244);
      doc.setDrawColor(187, 247, 208);
      doc.setLineWidth(0.3);
      doc.roundedRect(margin, y, contentWidth, 11, 1.8, 1.8, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(...EMERALD);
      putText('No current medications carry an elevated prescribing risk flag for this patient.', margin + 5, y + 6.7);
      y += 15;
    } else {
      for (const rf of redFlagCards) {
        const pal = getRiskPalette(rf.riskScore, rf.isWarningOnly, rf.hasBlockedMetabolicPathway);
        const cardInnerX = margin + 6.5;
        const innerW = contentWidth - 11.5;

        // Deduplicate drug title (avoids "BUPROPION (WELLBUTRIN) (Bupropion)")
        const cleanName = sanitizePdfText(rf.name);
        const cleanGeneric = sanitizePdfText(rf.genericName);
        const nameAlreadyHasGeneric =
          !cleanGeneric ||
          cleanName.toLowerCase() === cleanGeneric.toLowerCase() ||
          cleanName.toLowerCase().includes(cleanGeneric.toLowerCase());
        const titleBase = nameAlreadyHasGeneric
          ? cleanName.toUpperCase()
          : `${cleanName.toUpperCase()} (${cleanGeneric})`;
        const titleWithStatus = rf.isDiscontinued ? `${titleBase} [PRIOR / DISCONTINUED]` : titleBase;

        // Right-hand visual risk meter + badge width
        const matchedTierForCard = tierReport?.medications.find(
          (mt) =>
            mt.activeIngredient === normalizeDrugGenericKey(rf.genericName || rf.name) ||
            mt.drugName.toLowerCase() === rf.name.toLowerCase()
        );
        const cardIsFormalContra = Boolean(matchedTierForCard?.isContraindicated || rf.isContraindicatedBadge);
        const cardIsHighPriorityAlert = Boolean(!cardIsFormalContra && matchedTierForCard?.isHighPrioritySafetyAlert);

        const scoreBadgeText = cardIsFormalContra
          ? `FORMAL CONTRA. \u00B7 RISK ${rf.riskScore}/10`
          : cardIsHighPriorityAlert
            ? `HIGH-PRIORITY ALERT \u00B7 ${rf.riskScore}/10`
            : rf.isWarningOnly
              ? `WARNING \u00B7 RISK ${rf.riskScore}/10`
              : `RISK ${rf.riskScore}/10 \u00B7 ${rf.riskTier.toUpperCase()}`;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.2);
        const badgeW = Math.min(Math.max(measureWidth(scoreBadgeText) + 5.5, 32), 68);
        const meterW = 19.5; // 10 mini segments
        const rightClusterW = badgeW + meterW + 4;

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.2);
        const titleMaxW = Math.max(48, contentWidth - rightClusterW - 14);
        const titleLines = splitLines(titleWithStatus, titleMaxW);
        const headerH = Math.max(10.5, titleLines.length * 4.0 + 5.0);

        const regimenText = `Regimen: ${rf.dose || 'As documented'}  \u00B7  ${rf.route || 'Oral'}  \u00B7  ${rf.frequency || 'As directed'
          }${rf.isDiscontinued ? '  (Prior / Discontinued Exposure)' : ''}${rf.hasMultipleSeriousRisks ? '  \u00B7  [!] Multiple Serious Risks' : ''}`;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.2);
        const regimenLines = splitLines(regimenText, innerW);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.4);
        const reasonPrefix = cardIsFormalContra
          ? 'FORMAL CONTRAINDICATION: '
          : cardIsHighPriorityAlert
            ? 'HIGH-PRIORITY SAFETY ALERT (Not Formal Contraindication): '
            : rf.isWarningOnly
              ? 'Safety Warning: '
              : 'Primary Safety Finding: ';
        const reasonLines = splitLines(`${reasonPrefix}${rf.primaryReason}`, innerW);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.1);
        const pathwayText = rf.gene
          ? `Implicated Pathway: ${rf.gene}${rf.phenotype ? ` (${rf.phenotype})` : ''}. ${rf.fullExplanation}`
          : rf.fullExplanation;
        const pathwayLines = splitLines(pathwayText, innerW);

        // Deduplicated supporting evidence bullets (avoid echoing identical PRR copy verbatim)
        const bulletItems: string[][] = [];
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.8);
        const seenBulletNorm = new Set<string>();
        for (const rawR of rf.reasons.slice(0, 3)) {
          const cleanR = sanitizePdfText(rawR);
          if (!cleanR) continue;
          const norm = cleanR.toLowerCase();
          if (seenBulletNorm.has(norm)) continue;
          seenBulletNorm.add(norm);
          bulletItems.push(splitLines(cleanR, innerW - 5));
        }

        let prrLines: string[] = [];
        if (typeof rf.prrValue === 'number' && !Number.isNaN(rf.prrValue)) {
          const prrText = `Statistical FDA FAERS Signal: PRR ${rf.prrValue.toFixed(2)}x${typeof rf.chiSquare === 'number' ? ` (Yates Chi-sq: ${rf.chiSquare.toFixed(1)})` : ''
            } - Spontaneous reporting disproportionality metric (1.0x = comparator baseline; >= 2.0x = statistical signal). NOT an incidence rate, does NOT adjust for prescription exposure, and does NOT alone establish a contraindication.`;
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(6.8);
          prrLines = splitLines(prrText, innerW - 4);
        }

        let bwLines: string[] = [];
        if (rf.boxedWarningSummary) {
          const cleanBw = sanitizePdfText(rf.boxedWarningSummary);
          const trimmedBw = cleanBw.length > 260 ? cleanBw.slice(0, 257).trim() + '...' : cleanBw;
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(6.7);
          bwLines = splitLines(trimmedBw, innerW - 6);
        }

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.0);
        const recLines = splitLines(rf.recommendation, innerW - 6);

        // Compute dynamic inset heights & total card height
        const prrBoxH = prrLines.length > 0 ? prrLines.length * 3.2 + 4.0 : 0;
        const bwBoxH = bwLines.length > 0 ? 4.2 + bwLines.length * 3.1 + 2.6 : 0;
        const recBoxH = 4.2 + recLines.length * 3.25 + 2.8;

        const bulletsTotalH = bulletItems.reduce((acc, lines) => acc + lines.length * 3.1 + 1.0, 0);

        let cardHeight = headerH + 3.2;
        cardHeight += regimenLines.length * 3.2 + 1.8;
        cardHeight += reasonLines.length * 3.45 + 1.4;
        cardHeight += pathwayLines.length * 3.35 + 1.8;
        if (bulletsTotalH > 0) cardHeight += bulletsTotalH + 1.2;
        if (prrBoxH > 0) cardHeight += prrBoxH + 2.2;
        if (bwBoxH > 0) cardHeight += bwBoxH + 2.2;
        cardHeight += recBoxH + 3.8;

        ensureSpace(cardHeight + 4.5);

        // Outer Card Shell (bold crimson outline for Contraindicated cards)
        doc.setFillColor(255, 255, 255);
        doc.setDrawColor(...(rf.isContraindicatedBadge ? CRIMSON : pal.border));
        doc.setLineWidth(rf.isContraindicatedBadge ? 0.65 : 0.4);
        doc.roundedRect(margin, y, contentWidth, cardHeight, 2, 2, 'FD');

        // Soft Tinted Header Band
        doc.setFillColor(...pal.bg);
        doc.roundedRect(margin + 0.3, y + 0.3, contentWidth - 0.6, headerH, 1.8, 1.8, 'F');
        // Square off bottom corners of header band cleanly
        doc.rect(margin + 0.3, y + headerH - 1.6, contentWidth - 0.6, 1.8, 'F');
        doc.setDrawColor(...pal.border);
        doc.setLineWidth(0.25);
        doc.line(margin + 2.2, y + headerH + 0.2, pageWidth - margin - 0.3, y + headerH + 0.2);

        // Left Risk Accent Bar (spans entire card height)
        doc.setFillColor(...pal.accent);
        doc.roundedRect(margin, y, 2.2, cardHeight, 1.0, 1.0, 'F');

        // Card Title
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.2);
        doc.setTextColor(...pal.accentDark);
        putText(titleLines, cardInnerX, y + 6.4);

        // Right-side 10-segment visual risk bar + pill badge
        const badgeX = pageWidth - margin - 4 - badgeW;
        const badgeY = y + (headerH - 5.4) / 2;
        doc.setFillColor(...pal.accent);
        doc.roundedRect(badgeX, badgeY, badgeW, 5.4, 1.2, 1.2, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.2);
        doc.setTextColor(255, 255, 255);
        putText(scoreBadgeText, badgeX + badgeW / 2, badgeY + 3.7, { align: 'center' });

        // 10-segment mini risk meter just to the left of the badge
        const meterStartX = badgeX - meterW - 2.5;
        const meterY = badgeY + 1.0;
        for (let seg = 1; seg <= 10; seg++) {
          const sx = meterStartX + (seg - 1) * 1.95;
          if (seg <= rf.riskScore) {
            doc.setFillColor(...pal.accent);
          } else {
            doc.setFillColor(226, 232, 240);
          }
          doc.roundedRect(sx, meterY, 1.35, 3.4, 0.3, 0.3, 'F');
        }

        // Card Body
        let cy = y + headerH + 4.2;

        // Regimen metadata line
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.2);
        doc.setTextColor(...INK_MUTED);
        putText(regimenLines, cardInnerX, cy);
        cy += regimenLines.length * 3.2 + 1.8;

        // Primary Finding
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.4);
        doc.setTextColor(...pal.accentDark);
        putText(reasonLines, cardInnerX, cy);
        cy += reasonLines.length * 3.45 + 1.4;

        // Clinical explanation
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.1);
        doc.setTextColor(...INK_SECONDARY);
        putText(pathwayLines, cardInnerX, cy);
        cy += pathwayLines.length * 3.35 + 1.8;

        // Vector-dot bullet points
        if (bulletItems.length > 0) {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(6.8);
          for (const lines of bulletItems) {
            doc.setFillColor(...pal.accent);
            doc.circle(cardInnerX + 1.2, cy - 1.0, 0.65, 'F');
            doc.setTextColor(...INK_MUTED);
            putText(lines, cardInnerX + 3.8, cy);
            cy += lines.length * 3.1 + 1.0;
          }
          cy += 1.2;
        }

        // FDA Safety Signal shaded strip
        if (prrLines.length > 0) {
          doc.setFillColor(...pal.bg);
          doc.setDrawColor(...pal.border);
          doc.setLineWidth(0.2);
          doc.roundedRect(cardInnerX, cy - 2.6, innerW, prrBoxH, 1.2, 1.2, 'FD');
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(6.8);
          doc.setTextColor(...pal.accentDark);
          putText(prrLines, cardInnerX + 2.2, cy + 0.6);
          cy += prrBoxH + 2.2;
        }

        // FDA Boxed Warning inset box
        if (bwLines.length > 0) {
          doc.setFillColor(...AMBER_BG);
          doc.setDrawColor(...AMBER_BORDER);
          doc.setLineWidth(0.25);
          doc.roundedRect(cardInnerX, cy - 2.6, innerW, bwBoxH, 1.2, 1.2, 'FD');
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(6.2);
          doc.setTextColor(...AMBER_DARK);
          putText('FDA PACKAGE INSERT BOXED WARNING', cardInnerX + 3, cy + 0.8);
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(6.7);
          doc.setTextColor(146, 64, 14);
          putText(bwLines, cardInnerX + 3, cy + 4.4);
          cy += bwBoxH + 2.2;
        }

        // Clinical Recommendation footer strip
        doc.setFillColor(...TEAL_LIGHT_BG);
        doc.setDrawColor(...TEAL_BORDER);
        doc.setLineWidth(0.25);
        doc.roundedRect(cardInnerX, cy - 2.6, innerW, recBoxH, 1.2, 1.2, 'FD');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.2);
        doc.setTextColor(...TEAL_DARK);
        putText('CLINICAL RECOMMENDATION', cardInnerX + 3, cy + 0.8);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.0);
        doc.setTextColor(17, 94, 89); // teal-800
        putText(recLines, cardInnerX + 3, cy + 4.4);

        y += cardHeight + 4.5;
      }
    }

    // =========================================================================
    // 5. LABORATORY-REPORTED GENETIC FINDINGS TABLE (ONLY WHEN DNA PRESENT)
    // =========================================================================
    if (hasGeneticData && safeLabFindings.length > 0) {
      // Ensure section header + table header + at least the first row stay together
      ensureSpace(36);
      drawSectionHeader(
        'LABORATORY-REPORTED GENETIC FINDINGS (ACCORDANCE EVIDENCE)',
        'Verified molecular testing results from accredited reference laboratories'
      );

      ensureSpace(14);
      doc.setFillColor(241, 245, 249);
      doc.setDrawColor(...BORDER_SUBTLE);
      doc.setLineWidth(0.25);
      doc.roundedRect(margin, y, contentWidth, 6.8, 1.2, 1.2, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      doc.setTextColor(...INK_PRIMARY);
      putText('GENE', margin + 2.5, y + 4.6);
      putText('GENOTYPE', margin + 23, y + 4.6);
      putText('PHENOTYPE / ACTIVITY', margin + 50, y + 4.6);
      putText('TESTING LAB', margin + 102, y + 4.6);
      putText('SOURCE EVIDENCE', margin + 137, y + 4.6);
      y += 7.2;

      safeLabFindings.forEach((lab, rowIdx) => {
        const isAltered = this.isPhenotypeAltered(lab.reportedPhenotype || '');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.1);
        const geneLines = splitLines(lab.gene || '', 19);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.9);
        const genoLines = splitLines(lab.reportedGenotype || 'Reported', 24.5);

        doc.setFont('helvetica', isAltered ? 'bold' : 'normal');
        doc.setFontSize(6.9);
        const phenoLines = splitLines(lab.reportedPhenotype || 'Documented', 49);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.8);
        const labLines = splitLines(
          `${lab.labName || 'Reference Lab'}${lab.reportDate ? ` (${lab.reportDate})` : ''}`,
          32.5
        );
        const srcLines = splitLines(
          lab.exactSupportingText || 'Reported pharmacogenomic allele',
          contentWidth - 139.5
        );

        const maxLines = Math.min(
          4,
          Math.max(1, geneLines.length, genoLines.length, phenoLines.length, labLines.length, srcLines.length)
        );
        const rowH = maxLines * 3.35 + 3.6;

        ensureSpace(rowH + 2);

        if (rowIdx % 2 === 1) {
          doc.setFillColor(...SURFACE_SOFT);
          doc.rect(margin, y, contentWidth, rowH, 'F');
        }

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.1);
        doc.setTextColor(...(isAltered ? CRIMSON_DARK : INK_PRIMARY));
        putText(geneLines.slice(0, 3), margin + 2.5, y + 4.1);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.9);
        doc.setTextColor(...INK_PRIMARY);
        putText(genoLines.slice(0, 3), margin + 23, y + 4.1);

        doc.setFont('helvetica', isAltered ? 'bold' : 'normal');
        doc.setTextColor(...(isAltered ? CRIMSON : INK_SECONDARY));
        putText(phenoLines.slice(0, 3), margin + 50, y + 4.1);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.8);
        doc.setTextColor(...INK_MUTED);
        putText(labLines.slice(0, 3), margin + 102, y + 4.1);
        putText(srcLines.slice(0, 3), margin + 137, y + 4.1);

        doc.setDrawColor(...BORDER_SUBTLE);
        doc.setLineWidth(0.2);
        doc.line(margin, y + rowH, pageWidth - margin, y + rowH);
        y += rowH;
      });
      y += 4;
    }

    // =========================================================================
    // 6. COMPLETE EVALUATED PRESCRIPTION MATRIX (ACTIVE & PRIOR)
    // =========================================================================
    // Ensure section header + table header + at least the first row stay together
    ensureSpace(safeMeds.length > 0 ? 38 : 26);
    drawSectionHeader(
      'PRESCRIPTIONS EVALUATED (ACTIVE & DOCUMENTED PRIOR MEDICATIONS)',
      hasGeneticData
        ? 'Verified medications, dosages, clearance pathways, and 1-10 prescribing risk scores'
        : 'Verified medications, dosages, indications, and 1-10 prescribing risk scores'
    );

    if (safeMeds.length === 0) {
      ensureSpace(12);
      printWrapped('No prescriptions recorded in this evaluation.', 7.5, 'normal', INK_MUTED, contentWidth, 4);
    } else {
      ensureSpace(12);
      doc.setFillColor(241, 245, 249);
      doc.setDrawColor(...BORDER_SUBTLE);
      doc.setLineWidth(0.25);
      doc.roundedRect(margin, y, contentWidth, 6.8, 1.2, 1.2, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      doc.setTextColor(...INK_PRIMARY);
      putText('MEDICATION & GENERIC', margin + 2.5, y + 4.6);
      putText('DOSAGE & STATUS', margin + 62, y + 4.6);
      putText(hasGeneticData ? 'CLEARANCE PATHWAY' : 'INDICATION / USE', margin + 110, y + 4.6);
      putText('RISK SCORE (1-10)', margin + 150, y + 4.6);
      y += 7.2;

      safeMeds.forEach((m, rowIdx) => {
        const matchedCm = safeConfirmedMeds.find(
          (cm) =>
            cm.medication.id === m.id ||
            cm.medication.name.trim().toLowerCase() === m.name.trim().toLowerCase()
        );
        const cs = matchedCm?.contraindicationStatus;
        const matchedCard = redFlagCards.find(
          (rc) =>
            rc.name.trim().toLowerCase() === m.name.trim().toLowerCase() ||
            (m.genericName && rc.genericName.trim().toLowerCase() === m.genericName.trim().toLowerCase())
        );
        const interSevs = this.getMatchingInteractionSeverities(m.name, m.genericName, safeInteractions);
        let rowPgxActionTier: ClinicalActionTier | undefined = undefined;
        if (hasGeneticData && cs?.hasMetabolizerDefect && cs?.gene) {
          const gKey = String(cs.gene).trim().toUpperCase();
          const canon = resolveCanonicalGenePhenotype(gKey, cs.phenotype, undefined);
          const rowEval = evaluateDrugSpecificPgx(m.name, m.genericName, {
            [gKey]: {
              gene: gKey,
              geneRole: canon.geneRole,
              phenotype: canon.phenotype,
              genotype: canon.genotype || '',
              isTested: canon.phenotype !== 'Not Tested',
              isActionableVariant: canon.isActionableVariant,
              hasConflict: false,
              observations: [],
              source: 'Pharmacogenomic Lab Report',
            },
          });
          rowPgxActionTier = rowEval?.clinicalActionTier;
        }
        const computedRisk = calculateMedicationRiskScore({
          medicationName: m.name,
          prrValue: matchedCard?.prrValue ?? cs?.prrValue ?? null,
          hasHighPrr: Boolean(cs?.hasHighPrr || matchedCard?.prrValue),
          hasBoxedWarning: Boolean(cs?.hasBoxedWarning || matchedCm?.fdaLabel?.boxedWarning),
          hasMetabolizerDefect: Boolean(hasGeneticData && cs?.hasMetabolizerDefect),
          hasGeneticData,
          gene: cs?.gene,
          phenotype: cs?.phenotype,
          pgxActionTier: rowPgxActionTier,
          interactionSeverities: interSevs,
        });
        const rowIsContraindicated = Boolean(
          computedRisk.isDualMetabolicAdrContraindicated ||
          rowPgxActionTier === 'contraindicated' ||
          matchedCard?.isContraindicatedBadge
        );
        const isElevated =
          rowIsContraindicated ||
          computedRisk.score >= 5 ||
          Boolean(m.isContraindicated) ||
          Boolean(matchedCm?.isContraindicated);
        const isDiscontinued = (m as any).status === 'discontinued';

        const cleanName = sanitizePdfText(m.name);
        const cleanGeneric = sanitizePdfText(m.genericName);
        const medLabel =
          cleanGeneric && !cleanName.toLowerCase().includes(cleanGeneric.toLowerCase())
            ? `${cleanName} (${cleanGeneric})`
            : cleanName;
        const doseLabel = `${m.dose || 'As documented'} \u00B7 ${m.route || 'Oral'} \u00B7 ${isDiscontinued ? 'Prior / Discontinued' : m.frequency || 'As directed'
          }`;
        const pathway = hasGeneticData
          ? this.resolveMetabolicPathwayLabel(m)
          : m.indication || 'As documented';
        const rowStatusLabel = rowIsContraindicated ? 'Contraindicated' : computedRisk.tier;
        const statusText = `${computedRisk.score}/10 (${rowStatusLabel})${isDiscontinued ? ' [Prior]' : ''}`;

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.1);
        const medLines = splitLines(medLabel, 57);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.9);
        const doseLines = splitLines(doseLabel, 45);
        const pathLines = splitLines(pathway, 37);

        doc.setFont('helvetica', isElevated ? 'bold' : 'normal');
        doc.setFontSize(6.9);
        const statLines = splitLines(statusText, contentWidth - 152.5);

        const maxLines = Math.max(1, medLines.length, doseLines.length, pathLines.length, statLines.length);
        const rowH = maxLines * 3.4 + 3.8;
        ensureSpace(rowH + 2);

        if (rowIdx % 2 === 1) {
          doc.setFillColor(...SURFACE_SOFT);
          doc.rect(margin, y, contentWidth, rowH, 'F');
        }

        const rowHasBlockedPathway = Boolean(hasGeneticData && cs?.hasMetabolizerDefect);
        const rowIsFlagged = Boolean(m.isContraindicated) || Boolean(matchedCm?.isContraindicated) || Boolean(matchedCard);
        const rowIsWarnOnly =
          rowIsFlagged &&
          !rowIsContraindicated &&
          isWarningOnlyFlag(
            computedRisk.score,
            rowHasBlockedPathway,
            computedRisk.isDualMetabolicAdrContraindicated
          );
        const riskPal = getRiskPalette(computedRisk.score, rowIsWarnOnly, rowHasBlockedPathway);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.1);
        doc.setTextColor(
          ...(rowIsContraindicated
            ? CRIMSON_DARK
            : rowIsWarnOnly
              ? AMBER_DARK
              : computedRisk.score >= 7 || rowHasBlockedPathway
                ? CRIMSON_DARK
                : computedRisk.score >= 3
                  ? AMBER_DARK
                  : INK_PRIMARY)
        );
        putText(medLines, margin + 2.5, y + 4.2);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.9);
        doc.setTextColor(...INK_SECONDARY);
        putText(doseLines, margin + 62, y + 4.2);
        putText(pathLines, margin + 110, y + 4.2);

        doc.setFont('helvetica', isElevated ? 'bold' : 'normal');
        doc.setFontSize(6.9);
        doc.setTextColor(...riskPal.accent);
        putText(statLines, margin + 150, y + 4.2);

        doc.setDrawColor(...BORDER_SUBTLE);
        doc.setLineWidth(0.2);
        doc.line(margin, y + rowH, pageWidth - margin, y + rowH);
        y += rowH;
      });
      y += 4.5;
    }

    // =========================================================================
    // 6B. PATIENT-SPECIFIC GENE-DRUG CLEARANCE FINDINGS (DYNAMIC CARD HEIGHT)
    // =========================================================================
    if (safeDnaFindings.length > 0) {
      drawSectionHeader(
        'PATIENT-SPECIFIC GENE-DRUG CLEARANCE MECHANISMS',
        'Direct metabolic interactions between tested alleles and documented prescriptions'
      );

      for (const d of safeDnaFindings) {
        const innerW = contentWidth - 10;
        const dName = sanitizePdfText(d.medicineName || d.gene);
        const dGen = sanitizePdfText(d.genericName);
        const dTitle =
          dGen && !dName.toLowerCase().includes(dGen.toLowerCase()) ? `${dName} (${dGen})` : dName;
        const matchedRf = redFlagCards.find(
          (rf) =>
            rf.name.toLowerCase() === (d.medicineName || '').toLowerCase() ||
            (d.genericName && rf.genericName.toLowerCase() === String(d.genericName).toLowerCase())
        );
        const isCardContra = Boolean(matchedRf?.isContraindicatedBadge);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.6);
        const headerLines = splitLines(
          `${isCardContra ? '[CONTRAINDICATED] ' : ''}${dTitle} - Pathway: ${d.gene} (${d.phenotype})`,
          innerW
        );
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.0);
        const impactLines = splitLines(
          `Impact: ${d.plainPhenotypeDescription || d.whatItMeans || 'Altered hepatic clearance detected.'}`,
          innerW
        );
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.9);
        const guideLines = splitLines(
          `Guidance: ${d.clinicalGuidance || 'Discuss dose adjustment or alternative therapy with prescriber.'}`,
          innerW
        );

        const cardH =
          4.2 +
          headerLines.length * 3.5 +
          1.2 +
          impactLines.length * 3.3 +
          1.2 +
          guideLines.length * 3.3 +
          3.2;

        ensureSpace(cardH + 3.5);
        doc.setFillColor(...(isCardContra ? CRIMSON_BG : SURFACE_SOFT));
        doc.setDrawColor(...(isCardContra ? CRIMSON : BORDER_SUBTLE));
        doc.setLineWidth(isCardContra ? 0.55 : 0.3);
        doc.roundedRect(margin, y, contentWidth, cardH, 1.5, 1.5, 'FD');
        doc.setFillColor(...(isCardContra ? CRIMSON : TEAL_DARK));
        doc.roundedRect(margin, y, 1.8, cardH, 0.8, 0.8, 'F');

        let cy = y + 4.6;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.6);
        doc.setTextColor(...(isCardContra ? CRIMSON_DARK : INK_PRIMARY));
        putText(headerLines, margin + 5, cy);
        cy += headerLines.length * 3.5 + 1.2;

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.0);
        doc.setTextColor(...INK_SECONDARY);
        putText(impactLines, margin + 5, cy);
        cy += impactLines.length * 3.3 + 1.2;

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.9);
        doc.setTextColor(...(isCardContra ? CRIMSON_DARK : TEAL_DARK));
        putText(guideLines, margin + 5, cy);

        y += cardH + 3.2;
      }
      y += 2;
    }

    // =========================================================================
    // 7. HIGH-RISK DRUG-DRUG INTERACTIONS (DYNAMIC CARD HEIGHT)
    // =========================================================================
    if (safeInteractions.length > 0) {
      drawSectionHeader(
        hasGeneticData
          ? 'HIGH-RISK DRUG-DRUG-GENE MULTI-PATHWAY INTERACTIONS'
          : 'HIGH-RISK DRUG-DRUG INTERACTIONS',
        hasGeneticData
          ? 'Co-prescription interaction mechanisms and competitive enzyme inhibition'
          : 'Co-prescription interaction mechanisms and clinical management guidance'
      );

      for (const inter of safeInteractions) {
        const innerW = contentWidth - 10;
        const isContraInter =
          inter.classification === 'contraindication' ||
          String(inter.severity || '').toLowerCase().includes('contraindicated');
        const sevLabel = isContraInter
          ? 'ABSOLUTE CONTRAINDICATION'
          : `WARNING & PRECAUTION (${sanitizePdfText(inter.severity || 'CLINICAL REVIEW').toUpperCase()})`;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.1);
        const sevW = Math.min(measureWidth(sevLabel) + 6, 72);

        doc.setFontSize(7.8);
        const comboLines = splitLines(
          `COMBINATION: ${sanitizePdfText(inter.medicineNames || 'Co-prescribed regimen').toUpperCase()}`,
          Math.max(40, innerW - sevW - 4)
        );
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.0);
        const explLines = splitLines(`Mechanism: ${inter.plainExplanation || ''}`, innerW);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.9);
        const actionLines = splitLines(
          `Prescriber Action: ${inter.suggestedAction || ''}${inter.evidenceCitation ? ` | Source: ${inter.evidenceCitation}` : ''
          }`,
          innerW
        );

        const cardH =
          4.6 +
          comboLines.length * 3.6 +
          1.4 +
          explLines.length * 3.3 +
          1.4 +
          actionLines.length * 3.3 +
          3.2;

        const interAccent = isContraInter ? CRIMSON : AMBER;
        const interDark = isContraInter ? CRIMSON_DARK : AMBER_DARK;
        const interBg = isContraInter ? CRIMSON_BG : AMBER_BG;
        const interBorder = isContraInter ? CRIMSON_BORDER : AMBER_BORDER;

        ensureSpace(cardH + 3.5);
        doc.setFillColor(...interBg);
        doc.setDrawColor(...interBorder);
        doc.setLineWidth(0.35);
        doc.roundedRect(margin, y, contentWidth, cardH, 1.5, 1.5, 'FD');
        doc.setFillColor(...interAccent);
        doc.roundedRect(margin, y, 2.0, cardH, 0.8, 0.8, 'F');

        let cy = y + 5.0;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.8);
        doc.setTextColor(...interDark);
        putText(comboLines, margin + 5, cy);

        // Classification pill
        const sevX = pageWidth - margin - 4 - sevW;
        doc.setFillColor(...interAccent);
        doc.roundedRect(sevX, y + 2.2, sevW, 4.6, 1.0, 1.0, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(5.8);
        doc.setTextColor(255, 255, 255);
        putText(splitLines(sevLabel, sevW - 2)[0] || sevLabel, sevX + sevW / 2, y + 5.3, { align: 'center' });

        cy += comboLines.length * 3.6 + 1.4;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.0);
        doc.setTextColor(...INK_SECONDARY);
        putText(explLines, margin + 5, cy);
        cy += explLines.length * 3.3 + 1.4;

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.9);
        doc.setTextColor(...TEAL_DARK);
        putText(actionLines, margin + 5, cy);

        y += cardH + 3.2;
      }
      y += 2;
    }

    // =========================================================================
    // 8. PHYSICIAN-SUPERVISED DEPRESCRIBING & SAFETY PROTOCOL
    // =========================================================================
    const taperInnerW = contentWidth - 11;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    const taperWarnLines = splitLines(
      'IMPORTANT SAFETY NOTICE: DO NOT STOP PRESCRIBED MEDICATIONS ABRUPTLY',
      taperInnerW
    );

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.0);
    const taperBullets = [
      hasCnsOrPsychiatricMed
        ? 'Abrupt discontinuation of psychiatric or CNS-active medications can trigger severe withdrawal symptoms (including Antidepressant Discontinuation Syndrome, autonomic rebound, and acute mood instability).'
        : 'Abruptly stopping a prescribed medication without medical guidance can cause rebound symptoms or leave the underlying health condition untreated.',
      hasCnsOrPsychiatricMed
        ? 'Supervised Tapering: When medication changes are clinically appropriate, discuss a gradual physician-supervised taper schedule (such as 10% to 25% reductions every 2 to 4 weeks) while monitoring symptoms closely.'
        : 'Supervised Adjustment: Before changing a dose or switching therapies, review baseline labs, symptom timing, and therapeutic goals with your prescribing physician or pharmacist.',
      hasGeneticData
        ? 'Clinical Alternatives: If ongoing therapy is indicated, discuss alternative medications that bypass impaired CYP clearance pathways alongside evidence-based non-pharmacological options.'
        : 'Clinical Alternatives: If ongoing therapy is indicated, discuss alternative medications with a more favorable side-effect profile or evidence-based non-pharmacological options under physician supervision.',
      `Urgent Symptoms: ${URGENT_SYMPTOM_EVALUATION_NOTICE}`,
      `Record Verification: ${EXTRACTED_RECORD_REVIEW_NOTICE}`,
    ];
    const wrappedTaperBullets = taperBullets.map((b) => splitLines(b, taperInnerW - 4));

    const taperBoxH =
      5.0 +
      taperWarnLines.length * 3.7 +
      2.0 +
      wrappedTaperBullets.reduce((acc, lines) => acc + lines.length * 3.3 + 1.8, 0) +
      2.2;

    // Keep Section 8 header glued to the safety notice box
    ensureSpace(taperBoxH + 20);
    drawSectionHeader(
      'SAFE PHYSICIAN-SUPERVISED MEDICATION ADJUSTMENT PROTOCOL',
      'Mandatory safety guidance: Discontinuation precautions and supervised alternatives'
    );
    doc.setFillColor(255, 241, 242); // rose-50
    doc.setDrawColor(253, 164, 175); // rose-300
    doc.setLineWidth(0.35);
    doc.roundedRect(margin, y, contentWidth, taperBoxH, 2, 2, 'FD');
    doc.setFillColor(190, 18, 60); // rose-700
    doc.roundedRect(margin, y, 2.2, taperBoxH, 1.0, 1.0, 'F');

    let ty = y + 5.6;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(159, 18, 57);
    putText(taperWarnLines, margin + 5.5, ty);
    ty += taperWarnLines.length * 3.7 + 2.0;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.0);
    for (const lines of wrappedTaperBullets) {
      doc.setFillColor(190, 18, 60);
      doc.circle(margin + 6.7, ty - 1.0, 0.65, 'F');
      doc.setTextColor(...INK_SECONDARY);
      putText(lines, margin + 9.2, ty);
      ty += lines.length * 3.3 + 1.8;
    }

    y += taperBoxH + 5;

    // =========================================================================
    // 9. RECOMMENDED QUESTIONS FOR PATIENT-PHYSICIAN CONSULTATION
    // =========================================================================
    if (safeQuestions.length > 0) {
      drawSectionHeader(
        'STRUCTURED TOPICS & QUESTIONS FOR PRESCRIBING PHYSICIAN',
        'Bring this checklist to your appointment to guide a focused medication review'
      );

      for (let i = 0; i < safeQuestions.length; i++) {
        const qText = `${i + 1}. ${safeQuestions[i]}`;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        const qLines = splitLines(qText, contentWidth - 11);
        const needed = qLines.length * 3.8 + 3.0;
        ensureSpace(needed + 2);

        doc.setFillColor(255, 255, 255);
        doc.setDrawColor(...TEAL_DARK);
        doc.setLineWidth(0.3);
        doc.roundedRect(margin + 1.5, y + 0.6, 3.6, 3.6, 0.6, 0.6, 'FD');

        doc.setTextColor(...INK_PRIMARY);
        putText(qLines, margin + 8.0, y + 3.5);
        y += needed;
      }
      y += 3.5;
    }

    // =========================================================================
    // 10. METHODOLOGY, REGULATORY SURVEILLANCE & LEGAL DISCLAIMER
    // =========================================================================
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    const citations = hasGeneticData
      ? `Sources Consulted: Clinical Pharmacogenetics Implementation Consortium (CPIC Guidelines), ClinPGx / PharmGKB Knowledgebase, PharmVar, FDA FAERS Adverse Event Reporting System (US), DailyMed FDA Labeling (SPL), Health Canada Canada Vigilance Database, PMDA Japan, DPWG.\n\nScope & Limitations Notice: ${SCOPE_AND_LIMITATIONS_NOTICE} This Physician Discussion Packet does not claim HIPAA certification, FDA medical-device clearance, or exemption from applicable regulatory requirements. Only a qualified physician or pharmacist can adjust medication dosages or prescribe therapies.`
      : `Sources Consulted: FDA FAERS Adverse Event Reporting System (US), openFDA / DailyMed Drug Product Labeling (SPL), Health Canada Canada Vigilance Database, PMDA Japan, and peer-reviewed pharmacovigilance disproportionality literature.\n\nScope & Limitations Notice: ${SCOPE_AND_LIMITATIONS_NOTICE} This Physician Discussion Packet does not claim HIPAA certification, FDA medical-device clearance, or exemption from applicable regulatory requirements. Only a qualified physician or pharmacist can adjust medication dosages or prescribe therapies.`;
    const cLines = splitLines(citations, contentWidth);
    const citationsH = cLines.length * 3.4 + 4;
    ensureSpace(citationsH + 18);
    drawSectionHeader('METHODOLOGY, REGULATORY SURVEILLANCE CITATIONS & LEGAL NOTICE');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(...INK_MUTED);
    putText(cLines, margin, y + 2.4);
    y += citationsH;

    // =========================================================================
    // 11. RUNNING FOOTERS ON ALL PAGES (CLEAN ZERO-OVERLAP LAYOUT)
    // =========================================================================
    const totalPages = doc.getNumberOfPages();
    const generatedStamp = sanitizePdfText(
      `Generated ${new Date().toLocaleDateString()} ${new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      })}`
    );
    for (let i = 1; i <= totalPages; i++) {
      doc.setPage(i);
      doc.setDrawColor(...BORDER_SUBTLE);
      doc.setLineWidth(0.3);
      doc.line(margin, pageHeight - 11.5, pageWidth - margin, pageHeight - 11.5);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.6);
      doc.setTextColor(...INK_MUTED);
      putText('CONFIDENTIAL MEDICAL RECORD  \u00B7  PRESCRIPTION SCREEN', margin, pageHeight - 7);

      doc.setFont('helvetica', 'normal');
      putText(`${generatedStamp}  |  `, pageWidth - margin - 18, pageHeight - 7, { align: 'right' });

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(...INK_SECONDARY);
      putText(`Page ${i} of ${totalPages}`, pageWidth - margin, pageHeight - 7, { align: 'right' });
    }

    return doc;
  }

  private hasPsychiatricOrCnsMedication(
    meds: Medication[],
    cards: NormalizedRedFlagCard[]
  ): boolean {
    const cnsPattern =
      /ssri|snri|antidepressant|bupropion|wellbutrin|zyban|lexapro|escitalopram|citalopram|celexa|venlafaxine|effexor|desvenlafaxine|pristiq|sertraline|zoloft|fluoxetine|prozac|paroxetine|paxil|duloxetine|cymbalta|fluvoxamine|mirtazapine|trazodone|amitriptyline|vortioxetine|zolpidem|ambien|alprazolam|xanax|clonazepam|klonopin|lorazepam|ativan|diazepam|valium|triazolam|quetiapine|seroquel|aripiprazole|abilify|risperidone|olanzapine|ziprasidone|gabapentin|levetiracetam|topiramate|varenicline|chantix|amphetamine|adderall|methylphenidate|ritalin|atomoxetine|strattera|montelukast|singulair|lithium|lamotrigine/i;

    for (const m of meds) {
      const hay = `${m.name || ''} ${m.genericName || ''} ${m.indication || ''}`;
      if (cnsPattern.test(hay)) return true;
    }
    for (const c of cards) {
      const hay = `${c.name || ''} ${c.genericName || ''} ${c.primaryReason || ''}`;
      if (cnsPattern.test(hay)) return true;
    }
    return false;
  }

  private getMatchingInteractionSeverities(
    medName: string,
    genericName: string | undefined,
    interactions: any[]
  ): string[] {
    const mLow = (medName || '').trim().toLowerCase();
    const gLow = (genericName || '').trim().toLowerCase();
    const result: string[] = [];
    for (const inter of interactions || []) {
      const names = `${inter.medicineNames || ''} ${inter.medicineA || ''} ${inter.medicineB || ''}`.toLowerCase();
      if ((mLow && names.includes(mLow)) || (gLow && names.includes(gLow))) {
        result.push(inter.severity || 'moderate');
      }
    }
    return result;
  }

  private collectRedFlaggedMedications(
    confirmedMeds: MedicationReferenceInfo[],
    medications: Medication[],
    dnaFindings: any[],
    prrFindings: any[],
    hasGeneticData: boolean = true,
    interactions: any[] = []
  ): NormalizedRedFlagCard[] {
    const cards: NormalizedRedFlagCard[] = [];
    const seen = new Set<string>();

    const keyFor = (name?: string, generic?: string): string =>
      (generic || name || '').trim().toLowerCase();

    // 1. Authoritative contraindicated medications from EvidenceSummaryPacket
    for (const cm of confirmedMeds) {
      if (!cm.isContraindicated) continue;
      const m = cm.medication;
      const cs = cm.contraindicationStatus;
      const k = keyFor(m.name, m.genericName);
      if (!k || seen.has(k)) continue;
      seen.add(k);

      const useGeneticDefect = Boolean(hasGeneticData && cs?.hasMetabolizerDefect);

      let badgeText = 'SAFETY ALERT';
      if (useGeneticDefect && cs?.hasHighPrr) {
        badgeText = 'DUAL RISK: DNA + PRR';
      } else if (useGeneticDefect) {
        badgeText = 'IMPAIRED METABOLISM';
      } else if (cs?.hasHighPrr) {
        badgeText = 'ELEVATED SIDE-EFFECT RATE';
      }

      let recommendation = useGeneticDefect
        ? 'Review drug-specific CPIC/FDA prescribing guidance with your prescriber or pharmacist; do not discontinue abruptly without medical supervision.'
        : 'Monitor closely for reported adverse reactions and review risk-benefit profile and symptom history with prescribing physician; do not discontinue abruptly without medical supervision.';
      let evaluatedPgxTier: ClinicalActionTier | undefined = undefined;
      if (useGeneticDefect && cs?.gene) {
        const geneKey = String(cs.gene).trim().toUpperCase();
        const canonical = resolveCanonicalGenePhenotype(geneKey, cs.phenotype, undefined);
        const geneStatusMap: Record<string, ResolvedGeneStatus> = {
          [geneKey]: {
            gene: geneKey,
            geneRole: canonical.geneRole,
            phenotype: canonical.phenotype,
            genotype: canonical.genotype || '',
            isTested: canonical.phenotype !== 'Not Tested',
            isActionableVariant: canonical.isActionableVariant,
            hasConflict: false,
            observations: [],
            source: 'Pharmacogenomic Lab Report',
          },
        };
        const drugEval = evaluateDrugSpecificPgx(m.name, m.genericName, geneStatusMap);
        evaluatedPgxTier = drugEval?.clinicalActionTier;
        if (drugEval?.prescribingGuidance) {
          recommendation = `${drugEval.prescribingGuidance} (${drugEval.guidelineCitation}, ${drugEval.guidelineVersion}).`;
        }
      }

      const geneticPattern = /cyp|cpic|clinpgx|metabolizer|genotype|allele|pharmacogenom|genetic test|dna result/i;
      const filteredReasons = (Array.isArray(cs?.reasons) ? cs.reasons : []).filter((r: string) =>
        hasGeneticData ? true : !geneticPattern.test(r)
      );

      const rawPrimaryReason = cs?.primaryReason || cm.contraindicationReason || '';
      const safePrimaryReason =
        rawPrimaryReason && (hasGeneticData || !geneticPattern.test(rawPrimaryReason))
          ? rawPrimaryReason
          : useGeneticDefect
            ? 'Elevated risk due to impaired metabolic clearance and/or adverse event disproportionality.'
            : 'Disproportionately high rate of serious adverse side-effect reports compared to the baseline average.';

      const rawFullExplanation = cs?.fullExplanation || '';
      const safeFullExplanation =
        rawFullExplanation && (hasGeneticData || !geneticPattern.test(rawFullExplanation))
          ? rawFullExplanation
          : useGeneticDefect
            ? `Documented metabolic or surveillance safety risk for ${m.name}.`
            : `${m.name} shows a disproportionately high rate of serious adverse side-effect reports in FDA pharmacovigilance records compared to the baseline average of all other prescription drugs.`;

      const risk = calculateMedicationRiskScore({
        medicationName: m.name,
        prrValue: typeof cs?.prrValue === 'number' ? cs.prrValue : null,
        hasHighPrr: Boolean(cs?.hasHighPrr),
        hasBoxedWarning: Boolean(cs?.hasBoxedWarning || cm.fdaLabel?.boxedWarning),
        hasMetabolizerDefect: useGeneticDefect,
        hasGeneticData,
        hasCyp450GeneticVariation: hasGeneticData && (
          (cm.relevantLabFindings || []).some((lf: { gene?: string; phenotype?: string }) =>
            hasAlteredCyp450Phenotype(lf.gene, lf.phenotype)
          ) ||
          dnaFindings.some((df) => hasAlteredCyp450Phenotype(df.gene, df.phenotype)) ||
          hasAlteredCyp450Phenotype(cs?.gene, cs?.phenotype)
        ),
        gene: useGeneticDefect ? cs?.gene : undefined,
        phenotype: useGeneticDefect ? cs?.phenotype : undefined,
        pgxActionTier: evaluatedPgxTier,
        interactionSeverities: this.getMatchingInteractionSeverities(m.name, m.genericName, interactions),
      });

      const isDualMetabolicAdrContraindicated = false;
      const isContraindicatedBadge = Boolean(evaluatedPgxTier === 'contraindicated');
      const warnOnly = isContraindicatedBadge
        ? false
        : isWarningOnlyFlag(risk.score, useGeneticDefect, false);
      if (isContraindicatedBadge) {
        badgeText = 'FORMAL CONTRAINDICATION';
      }

      cards.push({
        name: m.name,
        genericName: m.genericName || m.name,
        dose: m.dose || 'As documented',
        route: m.route || 'Oral',
        frequency: m.frequency || 'As directed',
        isDiscontinued: m.status === 'discontinued',
        badgeText: warnOnly ? 'SAFETY WARNING' : badgeText,
        primaryReason: safePrimaryReason,
        gene: useGeneticDefect ? cs?.gene : undefined,
        phenotype: useGeneticDefect ? cs?.phenotype : undefined,
        fullExplanation: safeFullExplanation,
        reasons: filteredReasons,
        prrValue: typeof cs?.prrValue === 'number' ? cs.prrValue : undefined,
        chiSquare: typeof cs?.chiSquare === 'number' ? cs.chiSquare : undefined,
        boxedWarningSummary: cs?.boxedWarningSummary,
        recommendation,
        riskScore: risk.score,
        riskTier: risk.tier,
        hasBlockedMetabolicPathway: useGeneticDefect,
        isWarningOnly: warnOnly,
        isDualMetabolicAdrContraindicated,
        isContraindicatedBadge,
        hasMultipleSeriousRisks: risk.hasMultipleSeriousRisks,
      });
    }

    // 2. Fallback: Any medication in dnaFindings not already captured (ONLY when genetic data is present)
    if (hasGeneticData) {
      for (const df of dnaFindings) {
        const medName = df.medicineName || df.name;
        const generic = df.genericName || medName;
        const k = keyFor(medName, generic);
        if (!k || seen.has(k)) continue;
        seen.add(k);

        const matchedMed = medications.find(
          (m) => keyFor(m.name, m.genericName) === k || m.name.toLowerCase() === (medName || '').toLowerCase()
        );
        const risk = calculateMedicationRiskScore({
          medicationName: medName,
          hasMetabolizerDefect: true,
          hasGeneticData: true,
          gene: df.gene,
          phenotype: df.phenotype,
          interactionSeverities: this.getMatchingInteractionSeverities(medName, generic, interactions),
        });
        cards.push({
          name: medName,
          genericName: generic,
          dose: matchedMed?.dose || 'As documented',
          route: matchedMed?.route || 'Oral',
          frequency: matchedMed?.frequency || 'As directed',
          isDiscontinued: (matchedMed as any)?.status === 'discontinued',
          badgeText: 'DNA CLEARANCE ALERT',
          primaryReason: `Altered ${df.gene || 'CYP'} Clearance (${df.phenotype || 'Altered Metabolizer'})`,
          gene: df.gene,
          phenotype: df.phenotype,
          fullExplanation:
            df.plainPhenotypeDescription ||
            df.whatItMeans ||
            'Pharmacogenomic variant alters clearance of this medication.',
          reasons: [],
          recommendation:
            df.clinicalGuidance ||
            'Review dosage or alternative medication using an unimpaired metabolic pathway.',
          riskScore: risk.score,
          riskTier: risk.tier,
          hasBlockedMetabolicPathway: true,
          isWarningOnly: false,
        });
      }
    }

    // 3. Fallback: High PRR surveillance-only findings
    for (const pf of prrFindings) {
      const medName = pf.medicineName || pf.name;
      const generic = pf.genericName || medName;
      const k = keyFor(medName, generic);
      if (!k || seen.has(k)) continue;
      seen.add(k);

      const matchedMed = medications.find(
        (m) => keyFor(m.name, m.genericName) === k || m.name.toLowerCase() === (medName || '').toLowerCase()
      );
      const risk = calculateMedicationRiskScore({
        medicationName: medName,
        prrValue: typeof pf.prrValue === 'number' ? pf.prrValue : null,
        hasHighPrr: true,
        hasGeneticData,
        interactionSeverities: this.getMatchingInteractionSeverities(medName, generic, interactions),
      });
      const warnOnly = isWarningOnlyFlag(risk.score, false);
      cards.push({
        name: medName,
        genericName: generic,
        dose: matchedMed?.dose || 'As documented',
        route: matchedMed?.route || 'Oral',
        frequency: matchedMed?.frequency || 'As directed',
        isDiscontinued: (matchedMed as any)?.status === 'discontinued',
        badgeText: warnOnly ? 'SAFETY WARNING' : 'ELEVATED SIDE-EFFECT RATE',
        primaryReason: `${warnOnly ? 'Above-Average' : 'Disproportionately High'} Adverse Side-Effect Rate (${typeof pf.prrValue === 'number' ? pf.prrValue.toFixed(1) : pf.prrValue
          }x baseline average)`,
        fullExplanation:
          pf.explanation ||
          'FDA adverse event records show a disproportionately high rate of serious side effects compared to the baseline average across other prescription drugs.',
        reasons: [],
        prrValue: typeof pf.prrValue === 'number' ? pf.prrValue : undefined,
        chiSquare: typeof pf.chiSquare === 'number' ? pf.chiSquare : undefined,
        recommendation:
          'Monitor closely for adverse drug reactions and review risk-benefit profile with prescribing physician; do not discontinue abruptly without medical supervision.',
        riskScore: risk.score,
        riskTier: risk.tier,
        hasBlockedMetabolicPathway: false,
        isWarningOnly: warnOnly,
      });
    }

    return cards.sort((a, b) => b.riskScore - a.riskScore);
  }

  private buildCypHeaderTiles(
    labFindings: any[],
    enzymeMetabolism?: Record<
      string,
      { gene: string; phenotype: string; genotype?: string; isDefective: boolean; source: string }
    >,
    dnaFindings: any[] = []
  ): { gene: string; genotype: string; phenotype: string; isDefective: boolean }[] {
    const tiles: { gene: string; genotype: string; phenotype: string; isDefective: boolean }[] = [];
    const seen = new Set<string>();

    const sortedLabs = [...labFindings].sort((a, b) => {
      const aDef = this.isPhenotypeAltered(a.reportedPhenotype || '') ? 0 : 1;
      const bDef = this.isPhenotypeAltered(b.reportedPhenotype || '') ? 0 : 1;
      return aDef - bDef;
    });

    for (const lf of sortedLabs) {
      const gene = (lf.gene || '').trim().toUpperCase();
      if (!gene || seen.has(gene)) continue;
      seen.add(gene);
      const phenotype = lf.reportedPhenotype || 'Documented';
      tiles.push({
        gene,
        genotype: lf.reportedGenotype || '',
        phenotype,
        isDefective: this.isPhenotypeAltered(phenotype),
      });
    }

    if (tiles.length === 0 && enzymeMetabolism) {
      for (const entry of Object.values(enzymeMetabolism)) {
        if (!entry.isDefective) continue;
        const gene = entry.gene.toUpperCase();
        if (seen.has(gene)) continue;
        seen.add(gene);
        tiles.push({
          gene,
          genotype: entry.genotype || '',
          phenotype: entry.phenotype,
          isDefective: true,
        });
      }
    }

    if (tiles.length === 0) {
      for (const df of dnaFindings) {
        const gene = (df.gene || '').trim().toUpperCase();
        if (!gene || seen.has(gene)) continue;
        seen.add(gene);
        const phenotype = df.phenotype || 'Altered Metabolizer';
        tiles.push({
          gene,
          genotype: df.starAllele || df.genotype || '',
          phenotype,
          isDefective: this.isPhenotypeAltered(phenotype),
        });
      }
    }

    return tiles;
  }

  private isPhenotypeAltered(phenotype: string): boolean {
    const p = (phenotype || '').toLowerCase();
    if (!p) return false;
    if (p.includes('normal') && !p.includes('intermediate') && !p.includes('reduced') && !p.includes('poor')) {
      return false;
    }
    return (
      p.includes('poor') ||
      p.includes('intermediate') ||
      p.includes('rapid') ||
      p.includes('ultrarapid') ||
      p.includes('reduced') ||
      p.includes('decreased') ||
      p.includes('deficient') ||
      p.includes('altered') ||
      p.includes('sensitive')
    );
  }

  private resolveMetabolicPathwayLabel(m: Medication): string {
    if (m.metabolicPathway) return m.metabolicPathway;
    const text = `${m.name} ${m.genericName || ''}`.toLowerCase();
    if (text.includes('escitalopram') || text.includes('lexapro')) return 'CYP2C19, CYP2D6, CYP3A4';
    if (text.includes('citalopram') || text.includes('celexa') || text.includes('sertraline') || text.includes('zoloft')) {
      return 'CYP2C19 (Primary)';
    }
    if (text.includes('bupropion') || text.includes('wellbutrin') || text.includes('zyban')) {
      return 'CYP2B6, CYP2D6 (Inhibitor)';
    }
    if (text.includes('fluoxetine') || text.includes('prozac') || text.includes('paroxetine') || text.includes('paxil')) {
      return 'CYP2D6 (Primary / Inhibitor)';
    }
    if (text.includes('venlafaxine') || text.includes('duloxetine') || text.includes('tramadol') || text.includes('codeine')) {
      return 'CYP2D6';
    }
    if (text.includes('amlodipine') || text.includes('norvasc')) return 'CYP3A4';
    if (text.includes('triamterene') || text.includes('hydrochlorothiazide') || text.includes('maxzide')) {
      return 'Renal / Hepatic Clearance';
    }
    if (text.includes('warfarin') || text.includes('coumadin')) return 'CYP2C9 / VKORC1';
    if (text.includes('clopidogrel') || text.includes('plavix')) return 'CYP2C19 (Prodrug Bioactivation)';
    if (text.includes('simvastatin') || text.includes('atorvastatin')) return 'SLCO1B1 Hepatic Uptake Transporter (OATP1B1) / CYP3A4';
    return 'Hepatic / Renal Clearance';
  }
}
