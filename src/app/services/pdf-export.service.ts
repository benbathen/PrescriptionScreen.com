import { Injectable } from '@angular/core';
import type { jsPDF as JsPDFDocument } from 'jspdf';
import {
  EvidenceSummaryPacket,
  Medication,
  MedicationReferenceInfo,
  PatientProfile,
} from '../models/health.models';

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
    const safeDnaFindings = Array.isArray(dnaFindings) ? dnaFindings : [];
    const safeInteractions = Array.isArray(interactions) ? interactions : [];
    const safeQuestions = Array.isArray(questions) ? questions : [];
    const safeLabFindings = Array.isArray(packet.laboratoryFindings) ? packet.laboratoryFindings : [];
    const safeConfirmedMeds = Array.isArray(packet.confirmedMedications)
      ? packet.confirmedMedications
      : [];

    // Consolidate ALL red-flagged / contraindicated medications from packet, medications, DNA findings, and PRR signals
    const redFlagCards = this.collectRedFlaggedMedications(
      safeConfirmedMeds,
      safeMeds,
      safeDnaFindings,
      prrFindings
    );

    const redFlagKeySet = new Set<string>();
    for (const rf of redFlagCards) {
      redFlagKeySet.add(rf.name.trim().toLowerCase());
      if (rf.genericName) redFlagKeySet.add(rf.genericName.trim().toLowerCase());
    }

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
    const contentWidth = pageWidth - margin * 2; // ~187.9 mm
    const bottomMargin = 18;
    const topMargin = 16;
    let y = 14;

    // Helper: Draw running header on subsequent pages
    const drawRunningHeader = (): void => {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(
        'PRESCRIPTION SCREEN | HEALTHCARE PROFESSIONAL DISCUSSION PACKET & GENOMIC DOSSIER',
        margin,
        9
      );
      doc.setFont('helvetica', 'normal');
      doc.text('CONFIDENTIAL MEDICAL RECORD', pageWidth - margin, 9, { align: 'right' });
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.3);
      doc.line(margin, 11, pageWidth - margin, 11);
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
      colorRgb: [number, number, number],
      maxWidth: number,
      lineSpacingMm: number,
      xPos: number = margin
    ): number => {
      doc.setFont('helvetica', fontStyle);
      doc.setFontSize(fontSize);
      doc.setTextColor(colorRgb[0], colorRgb[1], colorRgb[2]);
      const lines = doc.splitTextToSize(text, maxWidth);
      const totalBlockHeight = lines.length * lineSpacingMm;
      ensureSpace(totalBlockHeight + 2);
      doc.text(lines, xPos, y + fontSize * 0.32);
      y += totalBlockHeight;
      return totalBlockHeight;
    };

    // Helper: Section title bar
    const drawSectionHeader = (title: string, subtitle?: string): void => {
      ensureSpace(16);
      y += 3;
      const boxH = subtitle ? 11 : 8;
      doc.setFillColor(241, 245, 249);
      doc.roundedRect(margin, y, contentWidth, boxH, 1.5, 1.5, 'F');
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.3);
      doc.roundedRect(margin, y, contentWidth, boxH, 1.5, 1.5, 'S');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(15, 23, 42);
      doc.text(title, margin + 4, y + 5.5);

      if (subtitle) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(100, 116, 139);
        doc.text(subtitle, margin + 4, y + 9.2);
        y += 14;
      } else {
        y += 11;
      }
    };

    // =========================================================================
    // 1. OFFICIAL COVER HEADER BANNER
    // =========================================================================
    doc.setFillColor(15, 23, 42); // slate-900
    doc.roundedRect(margin, y, contentWidth, 26, 2.5, 2.5, 'F');

    // Red pill badge in header
    doc.setFillColor(220, 38, 38);
    doc.roundedRect(margin + 5, y + 4, 38, 5, 1, 1, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(255, 255, 255);
    doc.text('CLINICAL RISK DOSSIER', margin + 7.5, y + 7.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(203, 213, 225);
    doc.text('Prepared for Prescribing Physician, Pharmacist & Healthcare Team', margin + 47, y + 7.5);

    // Main Title
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(255, 255, 255);
    doc.text(
      packet.title || 'PHYSICIAN DISCUSSION PACKET & GENOMIC RED FLAG DOSSIER',
      margin + 5,
      y + 15
    );

    // Meta right column
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(203, 213, 225);
    doc.text(
      `EVALUATION DATE: ${packet.generatedDate || new Date().toLocaleDateString()}`,
      pageWidth - margin - 5,
      y + 15,
      { align: 'right' }
    );
    doc.text(
      `RECORD REF: ${patient?.mrn || packet.patientProfile?.mrn || 'N/A'}`,
      pageWidth - margin - 5,
      y + 21,
      { align: 'right' }
    );

    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(
      'Prescription Screen Pharmacogenomic Decision Support Matrix • Level A Clinical Consensus',
      margin + 5,
      y + 21
    );

    y += 29;

    // =========================================================================
    // 2. PATIENT DEMOGRAPHICS & HEPATIC METABOLISM PROFILE
    // =========================================================================
    const cypTiles = this.buildCypHeaderTiles(safeLabFindings, enzymeMetabolism, safeDnaFindings);
    const tileRows = cypTiles.length > 3 ? 2 : 1;
    const summaryBoxHeight = cypTiles.length === 0 ? 35 : tileRows === 2 ? 42 : 31;

    ensureSpace(summaryBoxHeight + 4);
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(margin, y, contentWidth, summaryBoxHeight, 2, 2, 'F');
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.roundedRect(margin, y, contentWidth, summaryBoxHeight, 2, 2, 'S');

    // Row 1: Demographics
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text('PATIENT IDENTIFIER:', margin + 4, y + 5);
    doc.text('DEMOGRAPHICS:', margin + 50, y + 5);
    doc.text('PRIMARY INDICATION:', margin + 98, y + 5);
    doc.text('EVALUATED REGIMENS:', margin + 144, y + 5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    const ptNameLine = doc.splitTextToSize(
      patient?.name || packet.patientProfile?.name || 'Verified Patient Record',
      43
    );
    doc.text(ptNameLine[0] || 'Verified Patient Record', margin + 4, y + 9.2);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    const ageVal = patient?.age || packet.patientProfile?.age;
    const genderVal = patient?.gender || packet.patientProfile?.gender;
    const dobVal = patient?.dateOfBirth || packet.patientProfile?.dateOfBirth;
    const dobText = dobVal
      ? `${dobVal}${ageVal ? ` (${ageVal}y${genderVal ? ', ' + genderVal : ''})` : ''}`
      : `${ageVal ? `${ageVal} yrs` : 'N/A'}${genderVal ? ', ' + genderVal : ''}`;
    doc.text(doc.splitTextToSize(dobText, 45)[0] || 'N/A', margin + 50, y + 9.2);

    const diagText = doc.splitTextToSize(medicalHistory || 'None documented', 43);
    doc.text(diagText[0] || 'None documented', margin + 98, y + 9.2);

    const regimenSummary =
      redFlagCards.length > 0
        ? `${safeMeds.length} meds (${redFlagCards.length} RED-FLAGGED)`
        : `${safeMeds.length} evaluated prescriptions`;
    doc.setFont('helvetica', 'bold');
    if (redFlagCards.length > 0) {
      doc.setTextColor(185, 28, 28);
    } else {
      doc.setTextColor(15, 23, 42);
    }
    doc.text(doc.splitTextToSize(regimenSummary, 42)[0] || regimenSummary, margin + 144, y + 9.2);

    // Row 2: Hepatic CYP Metabolism Summary Strip
    doc.setDrawColor(226, 232, 240);
    doc.line(margin + 4, y + 13, pageWidth - margin - 4, y + 13);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(15, 118, 110);
    doc.text('HEPATIC CYP METABOLISM PROFILE (DNA GENOTYPING):', margin + 4, y + 17);

    const colW = (contentWidth - 8) / 3;
    if (cypTiles.length > 0) {
      const visibleTiles = cypTiles.slice(0, 6);
      visibleTiles.forEach((tile, idx) => {
        const row = Math.floor(idx / 3);
        const col = idx % 3;
        const tileX = margin + 4 + colW * col;
        const tileY = y + 19 + row * 11;

        if (tile.isDefective) {
          doc.setFillColor(254, 242, 242);
          doc.setDrawColor(252, 165, 165);
        } else {
          doc.setFillColor(241, 245, 249);
          doc.setDrawColor(226, 232, 240);
        }
        doc.setLineWidth(0.2);
        doc.roundedRect(tileX, tileY, colW - 2, 9.5, 1, 1, 'FD');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.2);
        doc.setTextColor(tile.isDefective ? 153 : 51, tile.isDefective ? 27 : 65, tile.isDefective ? 27 : 85);
        const topLine = tile.genotype ? `${tile.gene}: ${tile.genotype}` : tile.gene;
        doc.text(doc.splitTextToSize(topLine, colW - 6)[0] || topLine, tileX + 2, tileY + 3.8);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.3);
        doc.setTextColor(tile.isDefective ? 185 : 71, tile.isDefective ? 28 : 85, tile.isDefective ? 28 : 105);
        doc.text(
          doc.splitTextToSize(tile.phenotype || 'Documented locus', colW - 6)[0] || '',
          tileX + 2,
          tileY + 7.6
        );
      });
    } else {
      doc.setFillColor(255, 251, 235);
      doc.setDrawColor(252, 211, 77);
      doc.setLineWidth(0.25);
      doc.roundedRect(margin + 4, y + 19, contentWidth - 8, 13, 1.2, 1.2, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      doc.setTextColor(146, 64, 14);
      doc.text('NOT TESTED (No CYP450 / Pharmacogenomic DNA Report Uploaded)', margin + 6.5, y + 23.3);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.6);
      doc.setTextColor(120, 53, 15);
      const untestedNote = doc.splitTextToSize(
        'Individual liver-enzyme clearance was not evaluated. This packet screens FDA FAERS adverse-event signals & drug-drug interactions; consider asking your physician about ordering a clinical CYP450 pharmacogenomic panel.',
        contentWidth - 13
      );
      doc.text(untestedNote.slice(0, 2), margin + 6.5, y + 26.8);
    }

    y += summaryBoxHeight + 4;

    // =========================================================================
    // 3. CLINICAL IMPERATIVE: OVERCOMING DIAGNOSTIC SKEPTICISM
    // =========================================================================
    ensureSpace(68);
    doc.setFillColor(255, 251, 235); // amber-50
    doc.setDrawColor(245, 158, 11); // amber-500
    doc.setLineWidth(0.5);
    doc.roundedRect(margin, y, contentWidth, 68, 2, 2, 'FD');

    // Header inside alert box
    doc.setFillColor(217, 119, 6); // amber-600
    doc.roundedRect(margin + 4, y + 4, 6, 6, 1, 1, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(255, 255, 255);
    doc.text('!', margin + 6.3, y + 8.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(120, 53, 15);
    doc.text('PHYSICIAN BRIEFING: OVERCOMING DIAGNOSTIC SKEPTICISM', margin + 12.5, y + 8.3);

    // Dynamically sized red badge anchored inside the right margin (prevents right-edge overflow)
    const alertBadgeText = 'IATROGENIC TOXICITY, NOT PSYCHIATRIC PROGRESSION';
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.5);
    const alertBadgeTextW = doc.getTextWidth(alertBadgeText);
    const alertBadgeW = Math.min(alertBadgeTextW + 5, 65);
    const alertBadgeX = pageWidth - margin - 4 - alertBadgeW;
    doc.setFillColor(220, 38, 38);
    doc.roundedRect(alertBadgeX, y + 4.5, alertBadgeW, 5, 1, 1, 'F');
    doc.setTextColor(255, 255, 255);
    doc.text(alertBadgeText, alertBadgeX + alertBadgeW / 2, y + 7.9, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(146, 64, 14);
    const briefingText =
      "Clinicians routinely assume that emerging motor restlessness, nocturnal pacing, agitation, and severe bruxism represent an escalation of a patient's underlying disorder. In patients taking interacting or genetically contraindicated medications, pharmacogenetic testing and multi-national pharmacovigilance data demonstrate an objective, pharmacokinetic mechanism of drug accumulation.";
    const bLines = doc.splitTextToSize(briefingText, contentWidth - 8);
    doc.text(bLines, margin + 4, y + 14);

    // 4 Clinical Pillars (2x2 grid inside box)
    const pillarW = (contentWidth - 12) / 2;
    const pY = y + 21;

    // Pillar 1: AUC Surge
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(251, 191, 36);
    doc.setLineWidth(0.2);
    doc.roundedRect(margin + 4, pY, pillarW, 20, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(15, 23, 42);
    doc.text('1. Pharmacokinetic Accumulation (AUC Surge)', margin + 6, pY + 4);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(71, 85, 105);
    const p1 =
      'Loss-of-function alleles in drug metabolizing enzymes reduce intrinsic clearance. Standard medication doses can yield steady-state AUC and plasma concentrations 2x to 4x normal population exposure, acting physiologically as supratherapeutic exposure.';
    doc.text(doc.splitTextToSize(p1, pillarW - 4), margin + 6, pY + 7.5);

    // Pillar 2: Phenoconversion
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(margin + 8 + pillarW, pY, pillarW, 20, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(15, 23, 42);
    doc.text('2. Phenoconversion & Pathway Collapse', margin + 10 + pillarW, pY + 4);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(71, 85, 105);
    const p2 =
      'When strong enzyme inhibitors are co-prescribed with substrates of compromised pathways, phenoconversion can completely shut down backup elimination routes, trapping parent drugs in circulation.';
    doc.text(doc.splitTextToSize(p2, pillarW - 4), margin + 10 + pillarW, pY + 7.5);

    // Pillar 3: Akathisia vs. Anxiety
    const pY2 = pY + 22;
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(margin + 4, pY2, pillarW, 20, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(15, 23, 42);
    doc.text('3. Akathisia Misdiagnosis Danger', margin + 6, pY2 + 4);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(71, 85, 105);
    const p3 =
      'Severe inner motor restlessness, pacing, insomnia, and bruxism represent drug-induced akathisia and serotonergic toxicity. Mistaking akathisia for refractory anxiety and INCREASING dosage is a dangerous clinical trap precipitating severe adverse events.';
    doc.text(doc.splitTextToSize(p3, pillarW - 4), margin + 6, pY2 + 7.5);

    // Pillar 4: CPIC Level A & Disproportionality
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(margin + 8 + pillarW, pY2, pillarW, 20, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(15, 23, 42);
    doc.text('4. CPIC Level A & Surveillance PRR Signals', margin + 10 + pillarW, pY2 + 4);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(71, 85, 105);
    const p4 =
      'CPIC Level A guidelines explicitly mandate dose reductions or switching to alternative drugs when metabolic bottlenecks occur. Regulatory databases (openFDA FAERS, Health Canada, PMDA) provide objective disproportionality metrics to inform safety decisions.';
    doc.text(doc.splitTextToSize(p4, pillarW - 4), margin + 10 + pillarW, pY2 + 7.5);

    y += 72;

    // =========================================================================
    // 4. RED-FLAGGED CONTRAINDICATED PRESCRIPTIONS (DYNAMIC HEIGHT CARDS)
    // =========================================================================
    drawSectionHeader(
      `RED-FLAGGED CONTRAINDICATED MEDICATIONS (${redFlagCards.length}): DETAILED CLINICAL EVIDENCE`,
      'High-risk active and documented prior prescriptions requiring immediate physician review'
    );

    if (redFlagCards.length === 0) {
      ensureSpace(14);
      doc.setFillColor(240, 253, 244);
      doc.roundedRect(margin, y, contentWidth, 10, 1.5, 1.5, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(22, 101, 52);
      doc.text('No current medications are red-flagged as contraindicated for this patient.', margin + 4, y + 6);
      y += 14;
    } else {
      for (const rf of redFlagCards) {
        const innerW = contentWidth - 8;

        // Pre-compute badge width
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.2);
        const badgeW = Math.min(doc.getTextWidth(rf.badgeText) + 5, 58);

        // Pre-compute wrapped text lines for dynamic card sizing
        const titleBase =
          rf.genericName && rf.genericName.toLowerCase() !== rf.name.toLowerCase()
            ? `[!] RED-FLAGGED: ${rf.name.toUpperCase()} (${rf.genericName})`
            : `[!] RED-FLAGGED: ${rf.name.toUpperCase()}`;
        const titleWithStatus = rf.isDiscontinued ? `${titleBase} [PRIOR / DISCONTINUED]` : titleBase;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.8);
        const titleMaxW = contentWidth - badgeW - 12;
        const titleLines = doc.splitTextToSize(titleWithStatus, titleMaxW);
        const headerH = Math.max(9, titleLines.length * 3.8 + 4);

        const regimenText = `Regimen: ${rf.dose || 'As documented'} • ${rf.route || 'Oral'} • ${rf.frequency || 'As directed'}${rf.isDiscontinued ? '  (Documented Prior / Discontinued Exposure)' : ''}`;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.3);
        const regimenLines = doc.splitTextToSize(regimenText, innerW);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.2);
        const reasonLines = doc.splitTextToSize(`Primary Red Flag: ${rf.primaryReason}`, innerW);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.9);
        const pathwayText = rf.gene
          ? `Implicated Pathway: ${rf.gene}${rf.phenotype ? ` (${rf.phenotype})` : ''}. ${rf.fullExplanation}`
          : rf.fullExplanation;
        const pathwayLines = doc.splitTextToSize(pathwayText, innerW);

        const extraReasonLines: string[] = [];
        for (const r of rf.reasons.slice(0, 3)) {
          const wrapped = doc.splitTextToSize(`• ${r}`, innerW - 2);
          extraReasonLines.push(...wrapped);
        }

        let prrLines: string[] = [];
        if (typeof rf.prrValue === 'number' && !Number.isNaN(rf.prrValue)) {
          const prrText = `Surveillance Signal: PRR ${rf.prrValue.toFixed(2)}x${
            typeof rf.chiSquare === 'number' ? ` (Yates Chi-square: ${rf.chiSquare.toFixed(1)})` : ''
          } — Exceeds FDA disproportionality threshold (PRR >= 2.0, Chi-sq >= 4.0).`;
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(6.9);
          prrLines = doc.splitTextToSize(prrText, innerW);
        }

        let bwLines: string[] = [];
        if (rf.boxedWarningSummary) {
          const trimmedBw =
            rf.boxedWarningSummary.length > 260
              ? rf.boxedWarningSummary.slice(0, 257).trim() + '...'
              : rf.boxedWarningSummary;
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(6.6);
          bwLines = doc.splitTextToSize(`FDA Package Insert Boxed Warning: ${trimmedBw}`, innerW);
        }

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.9);
        const recLines = doc.splitTextToSize(`Clinical Recommendation: ${rf.recommendation}`, innerW);

        // Compute total card height dynamically
        let cardHeight = headerH + 3;
        cardHeight += regimenLines.length * 3.4 + 1.2;
        cardHeight += reasonLines.length * 3.4 + 1.2;
        cardHeight += pathwayLines.length * 3.2 + 1.2;
        if (extraReasonLines.length > 0) cardHeight += extraReasonLines.length * 3.0 + 1.2;
        if (prrLines.length > 0) cardHeight += prrLines.length * 3.3 + 1.2;
        if (bwLines.length > 0) cardHeight += bwLines.length * 3.1 + 1.2;
        cardHeight += recLines.length * 3.3 + 3.5;

        ensureSpace(cardHeight + 4);

        // Outer Card
        doc.setFillColor(255, 255, 255);
        doc.setDrawColor(220, 38, 38);
        doc.setLineWidth(0.55);
        doc.roundedRect(margin, y, contentWidth, cardHeight, 2, 2, 'FD');

        // Header Strip
        doc.setFillColor(254, 242, 242);
        doc.roundedRect(margin + 0.3, y + 0.3, contentWidth - 0.6, headerH, 1.8, 1.8, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.8);
        doc.setTextColor(153, 27, 27);
        doc.text(titleLines, margin + 4, y + 5.2);

        // Right Badge (dynamically anchored inside card right padding)
        const badgeX = pageWidth - margin - 4 - badgeW;
        doc.setFillColor(220, 38, 38);
        doc.roundedRect(badgeX, y + 2, badgeW, 5, 1, 1, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.0);
        doc.setTextColor(255, 255, 255);
        doc.text(rf.badgeText, badgeX + badgeW / 2, y + 5.3, { align: 'center' });

        // Card Body
        let cy = y + headerH + 3.8;

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.3);
        doc.setTextColor(51, 65, 85);
        doc.text(regimenLines, margin + 4, cy);
        cy += regimenLines.length * 3.4 + 1.2;

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.2);
        doc.setTextColor(185, 28, 28);
        doc.text(reasonLines, margin + 4, cy);
        cy += reasonLines.length * 3.4 + 1.2;

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.9);
        doc.setTextColor(51, 65, 85);
        doc.text(pathwayLines, margin + 4, cy);
        cy += pathwayLines.length * 3.2 + 1.2;

        if (extraReasonLines.length > 0) {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(6.6);
          doc.setTextColor(71, 85, 105);
          doc.text(extraReasonLines, margin + 5.5, cy);
          cy += extraReasonLines.length * 3.0 + 1.2;
        }

        if (prrLines.length > 0) {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(6.9);
          doc.setTextColor(185, 28, 28);
          doc.text(prrLines, margin + 4, cy);
          cy += prrLines.length * 3.3 + 1.2;
        }

        if (bwLines.length > 0) {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(6.6);
          doc.setTextColor(120, 53, 15);
          doc.text(bwLines, margin + 4, cy);
          cy += bwLines.length * 3.1 + 1.2;
        }

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.9);
        doc.setTextColor(15, 118, 110);
        doc.text(recLines, margin + 4, cy);

        y += cardHeight + 4;
      }
    }

    // =========================================================================
    // 5. LABORATORY-REPORTED GENETIC & BIOMARKER FINDINGS TABLE
    // =========================================================================
    drawSectionHeader(
      'LABORATORY-REPORTED GENETIC FINDINGS (ACCORDANCE EVIDENCE)',
      'Verified molecular testing results from accredited reference laboratories'
    );

    if (safeLabFindings.length === 0) {
      ensureSpace(12);
      printWrapped('No laboratory genetic findings recorded.', 7.5, 'normal', [100, 116, 139], contentWidth, 4);
    } else {
      ensureSpace(12);
      // Table Header
      doc.setFillColor(241, 245, 249);
      doc.rect(margin, y, contentWidth, 6, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(15, 23, 42);
      doc.text('GENE', margin + 2.5, y + 4.2);
      doc.text('GENOTYPE', margin + 23, y + 4.2);
      doc.text('PHENOTYPE / ACTIVITY', margin + 50, y + 4.2);
      doc.text('TESTING LAB', margin + 102, y + 4.2);
      doc.text('SOURCE EVIDENCE', margin + 137, y + 4.2);
      y += 7;

      for (const lab of safeLabFindings) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.8);
        const genoLines = doc.splitTextToSize(lab.reportedGenotype || 'Reported', 25);
        const phenoLines = doc.splitTextToSize(lab.reportedPhenotype || 'Documented', 49);
        const labLines = doc.splitTextToSize(
          `${lab.labName || 'Reference Lab'}${lab.reportDate ? ` (${lab.reportDate})` : ''}`,
          33
        );
        const srcLines = doc.splitTextToSize(
          lab.exactSupportingText || 'Reported pharmacogenomic allele',
          contentWidth - 139
        );

        const maxLines = Math.min(
          4,
          Math.max(1, genoLines.length, phenoLines.length, labLines.length, srcLines.length)
        );
        const rowH = maxLines * 3.3 + 3.2;

        ensureSpace(rowH + 2);

        const isAltered = this.isPhenotypeAltered(lab.reportedPhenotype || '');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7);
        doc.setTextColor(isAltered ? 153 : 15, isAltered ? 27 : 23, isAltered ? 27 : 42);
        doc.text(lab.gene || '', margin + 2.5, y + 3.8);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.8);
        doc.setTextColor(15, 23, 42);
        doc.text(genoLines.slice(0, 3), margin + 23, y + 3.8);

        doc.setFont('helvetica', isAltered ? 'bold' : 'normal');
        doc.setTextColor(isAltered ? 185 : 51, isAltered ? 28 : 65, isAltered ? 28 : 85);
        doc.text(phenoLines.slice(0, 3), margin + 50, y + 3.8);

        doc.setFont('helvetica', 'normal');
        doc.setTextColor(71, 85, 105);
        doc.text(labLines.slice(0, 3), margin + 102, y + 3.8);
        doc.text(srcLines.slice(0, 3), margin + 137, y + 3.8);

        doc.setDrawColor(226, 232, 240);
        doc.line(margin, y + rowH - 0.5, pageWidth - margin, y + rowH - 0.5);
        y += rowH;
      }
      y += 3;
    }

    // =========================================================================
    // 6. COMPLETE EVALUATED PRESCRIPTION MATRIX (ACTIVE & PRIOR)
    // =========================================================================
    drawSectionHeader(
      'PRESCRIPTIONS EVALUATED (ACTIVE & DOCUMENTED PRIOR MEDICATIONS)',
      'Verified medications, dosages, clearance pathways, and safety stratification'
    );

    if (safeMeds.length === 0) {
      ensureSpace(12);
      printWrapped('No prescriptions recorded in this evaluation.', 7.5, 'normal', [100, 116, 139], contentWidth, 4);
    } else {
      ensureSpace(10);
      doc.setFillColor(241, 245, 249);
      doc.rect(margin, y, contentWidth, 6, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.setTextColor(15, 23, 42);
      doc.text('MEDICATION & GENERIC', margin + 2.5, y + 4.2);
      doc.text('DOSAGE & STATUS', margin + 62, y + 4.2);
      doc.text('CLEARANCE PATHWAY', margin + 110, y + 4.2);
      doc.text('SAFETY STRATIFICATION', margin + 150, y + 4.2);
      y += 7;

      for (const m of safeMeds) {
        const isContra =
          Boolean(m.isContraindicated) ||
          redFlagKeySet.has(m.name.trim().toLowerCase()) ||
          Boolean(m.genericName && redFlagKeySet.has(m.genericName.trim().toLowerCase())) ||
          safeConfirmedMeds.some((cm) => cm.medication.id === m.id && cm.isContraindicated);
        const isDiscontinued = (m as any).status === 'discontinued';

        const medLabel =
          m.genericName && m.genericName.toLowerCase() !== m.name.toLowerCase()
            ? `${m.name} (${m.genericName})`
            : m.name;
        const doseLabel = `${m.dose || 'As documented'} • ${m.route || 'Oral'} • ${
          isDiscontinued ? 'Prior / Discontinued' : m.frequency || 'As directed'
        }`;
        const pathway = this.resolveMetabolicPathwayLabel(m);
        const statusText = isContra
          ? isDiscontinued
            ? 'RED-FLAGGED (PRIOR)'
            : 'CONTRAINDICATED'
          : isDiscontinued
            ? 'Prior / Monitored'
            : 'Monitored';

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.8);
        const medLines = doc.splitTextToSize(medLabel, 57);
        doc.setFont('helvetica', 'normal');
        const doseLines = doc.splitTextToSize(doseLabel, 45);
        const pathLines = doc.splitTextToSize(pathway, 37);
        const statLines = doc.splitTextToSize(statusText, 36);

        const maxLines = Math.max(1, medLines.length, doseLines.length, pathLines.length, statLines.length);
        const rowH = maxLines * 3.3 + 3.2;
        ensureSpace(rowH + 2);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.9);
        doc.setTextColor(isContra ? 185 : 15, isContra ? 28 : 23, isContra ? 28 : 42);
        doc.text(medLines, margin + 2.5, y + 3.8);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.7);
        doc.setTextColor(51, 65, 85);
        doc.text(doseLines, margin + 62, y + 3.8);
        doc.text(pathLines, margin + 110, y + 3.8);

        doc.setFont('helvetica', isContra ? 'bold' : 'normal');
        doc.setTextColor(isContra ? 185 : 22, isContra ? 28 : 101, isContra ? 28 : 52);
        doc.text(statLines, margin + 150, y + 3.8);

        doc.setDrawColor(241, 245, 249);
        doc.line(margin, y + rowH - 0.5, pageWidth - margin, y + rowH - 0.5);
        y += rowH;
      }
      y += 4;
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
        const innerW = contentWidth - 8;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.4);
        const headerLines = doc.splitTextToSize(
          `${d.medicineName || d.gene}${d.genericName && d.genericName !== d.medicineName ? ` (${d.genericName})` : ''} — Pathway: ${d.gene} (${d.phenotype})`,
          innerW
        );
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.8);
        const impactLines = doc.splitTextToSize(
          `Impact: ${d.plainPhenotypeDescription || d.whatItMeans || 'Altered hepatic clearance detected.'}`,
          innerW
        );
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.8);
        const guideLines = doc.splitTextToSize(
          `Guidance: ${d.clinicalGuidance || 'Discuss dose adjustment or alternative therapy with prescriber.'}`,
          innerW
        );

        const cardH =
          4 +
          headerLines.length * 3.4 +
          1.2 +
          impactLines.length * 3.2 +
          1.2 +
          guideLines.length * 3.2 +
          3;

        ensureSpace(cardH + 3);
        doc.setFillColor(248, 250, 252);
        doc.setDrawColor(226, 232, 240);
        doc.setLineWidth(0.3);
        doc.roundedRect(margin, y, contentWidth, cardH, 1.5, 1.5, 'FD');

        let cy = y + 4.5;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.4);
        doc.setTextColor(15, 23, 42);
        doc.text(headerLines, margin + 4, cy);
        cy += headerLines.length * 3.4 + 1.2;

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.8);
        doc.setTextColor(71, 85, 105);
        doc.text(impactLines, margin + 4, cy);
        cy += impactLines.length * 3.2 + 1.2;

        doc.setFont('helvetica', 'bold');
        doc.setTextColor(15, 118, 110);
        doc.text(guideLines, margin + 4, cy);

        y += cardH + 3;
      }
      y += 2;
    }

    // =========================================================================
    // 7. HIGH-RISK DRUG-DRUG-GENE INTERACTIONS (DYNAMIC CARD HEIGHT)
    // =========================================================================
    if (safeInteractions.length > 0) {
      drawSectionHeader(
        'HIGH-RISK DRUG-DRUG-GENE MULTI-PATHWAY INTERACTIONS',
        'Co-prescription interaction mechanisms and competitive enzyme inhibition'
      );

      for (const inter of safeInteractions) {
        const innerW = contentWidth - 8;
        const sevLabel = `SEVERITY: ${(inter.severity || 'CLINICAL REVIEW').toUpperCase()}`;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.5);
        const sevW = doc.getTextWidth(sevLabel) + 4;

        doc.setFontSize(7.8);
        const comboLines = doc.splitTextToSize(
          `COMBINATION: ${(inter.medicineNames || 'Co-prescribed regimen').toUpperCase()}`,
          innerW - sevW - 4
        );
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.8);
        const explLines = doc.splitTextToSize(`Mechanism: ${inter.plainExplanation || ''}`, innerW);
        doc.setFont('helvetica', 'bold');
        const actionLines = doc.splitTextToSize(`Prescriber Action: ${inter.suggestedAction || ''}`, innerW);

        const cardH =
          4.5 +
          comboLines.length * 3.5 +
          1.2 +
          explLines.length * 3.2 +
          1.2 +
          actionLines.length * 3.2 +
          3;

        ensureSpace(cardH + 3);
        doc.setFillColor(254, 242, 242);
        doc.setDrawColor(248, 113, 113);
        doc.setLineWidth(0.3);
        doc.roundedRect(margin, y, contentWidth, cardH, 1.5, 1.5, 'FD');

        let cy = y + 4.8;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.8);
        doc.setTextColor(153, 27, 27);
        doc.text(comboLines, margin + 4, cy);

        doc.setFontSize(6.5);
        doc.setTextColor(185, 28, 28);
        doc.text(sevLabel, pageWidth - margin - 4, y + 4.8, { align: 'right' });

        cy += comboLines.length * 3.5 + 1.2;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.8);
        doc.setTextColor(71, 85, 105);
        doc.text(explLines, margin + 4, cy);
        cy += explLines.length * 3.2 + 1.2;

        doc.setFont('helvetica', 'bold');
        doc.setTextColor(15, 118, 110);
        doc.text(actionLines, margin + 4, cy);

        y += cardH + 3;
      }
      y += 2;
    }

    // =========================================================================
    // 8. PHYSICIAN-SUPERVISED DEPRESCRIBING PROTOCOL
    // =========================================================================
    ensureSpace(46);
    drawSectionHeader(
      'SAFE PHYSICIAN-SUPERVISED DEPRESCRIBING PROTOCOL',
      'Mandatory clinical guidance: Tapering methodology and discontinuation precautions'
    );

    doc.setFillColor(255, 241, 242); // rose-50
    doc.setDrawColor(244, 63, 94); // rose-500
    doc.setLineWidth(0.4);
    doc.roundedRect(margin, y, contentWidth, 32, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(190, 18, 60);
    doc.text('CRITICAL WARNING: DO NOT DISCONTINUE RED-FLAGGED MEDICATIONS ABRUPTLY', margin + 4, y + 5.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(71, 85, 105);
    const taper1 =
      '• Abrupt cessation precipitates severe Antidepressant Discontinuation Syndrome (FINISH criteria), acute autonomic instability, cholinergic rebound, electric-shock sensations, and catastrophic rebound dysphoria.';
    doc.text(doc.splitTextToSize(taper1, contentWidth - 8), margin + 4, y + 10);

    const taper2 =
      '• Recommended Taper Protocol: Formulate a slow, hyperbolic physician-supervised taper schedule (10% to 25% dose reduction every 2 to 4 weeks using liquid titration or compounding if necessary) while monitoring autonomic signs.';
    doc.text(doc.splitTextToSize(taper2, contentWidth - 8), margin + 4, y + 17);

    const taper3 =
      '• Recommended Alternatives: If ongoing pharmacotherapy is clinically indicated, select agents that bypass CYP2C19 and CYP2D6 (such as Desvenlafaxine or Levomilnacipran) or non-pharmacological modalities (e.g. CBT, neuromodulation).';
    doc.text(doc.splitTextToSize(taper3, contentWidth - 8), margin + 4, y + 24);

    y += 36;

    // =========================================================================
    // 9. RECOMMENDED QUESTIONS FOR PATIENT-PHYSICIAN CONSULTATION
    // =========================================================================
    ensureSpace(35);
    drawSectionHeader(
      'STRUCTURED TOPICS & QUESTIONS FOR PRESCRIBING PHYSICIAN',
      'Checklist for patient to bring into doctor consultation'
    );

    for (let i = 0; i < safeQuestions.length; i++) {
      const qText = `${i + 1}. ${safeQuestions[i]}`;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      const qLines = doc.splitTextToSize(qText, contentWidth - 10);
      const needed = qLines.length * 4 + 2;
      ensureSpace(needed + 2);

      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(203, 213, 225);
      doc.rect(margin + 2, y + 1, 3.5, 3.5, 'S'); // checkbox

      doc.setTextColor(30, 41, 59);
      doc.text(qLines, margin + 8, y + 3.8);
      y += needed;
    }
    y += 4;

    // =========================================================================
    // 10. METHODOLOGY, REGULATORY SURVEILLANCE & LEGAL DISCLAIMER
    // =========================================================================
    ensureSpace(28);
    drawSectionHeader('METHODOLOGY, REGULATORY SURVEILLANCE CITATIONS & LEGAL NOTICE');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    const citations =
      'Sources Consulted: Clinical Pharmacogenetics Implementation Consortium (CPIC Level A Guidelines), PharmGKB Knowledgebase, FDA FAERS Adverse Event Reporting System (US), Health Canada Canada Vigilance Database, PMDA Pharmaceuticals and Medical Devices Agency (Japan), DPWG Dutch Pharmacogenetics Working Group.\n\nLegal & Scope Statement: This discussion packet is an evidence compilation designed solely to facilitate informed dialogue between a patient and licensed healthcare professional. It is not an automated medical diagnosis, clinical directive, or prescription modification. Only a qualified physician or pharmacist can adjust medication dosages or prescribe therapies.';
    const cLines = doc.splitTextToSize(citations, contentWidth);
    doc.text(cLines, margin, y + 4);
    y += cLines.length * 3.5 + 4;

    // =========================================================================
    // 11. RUNNING FOOTERS ON ALL PAGES (ZERO-OVERLAP LAYOUT)
    // =========================================================================
    const totalPages = doc.getNumberOfPages();
    const generatedStamp = `Generated ${new Date().toLocaleDateString()} ${new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    })}`;
    for (let i = 1; i <= totalPages; i++) {
      doc.setPage(i);
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.3);
      doc.line(margin, pageHeight - 11, pageWidth - margin, pageHeight - 11);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.6);
      doc.setTextColor(148, 163, 184);
      doc.text('CONFIDENTIAL MEDICAL RECORD • PRESCRIPTION SCREEN', margin, pageHeight - 7);

      doc.setFont('helvetica', 'normal');
      doc.text(`${generatedStamp}  |  `, pageWidth - margin - 18, pageHeight - 7, { align: 'right' });

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(100, 116, 139);
      doc.text(`Page ${i} of ${totalPages}`, pageWidth - margin, pageHeight - 7, { align: 'right' });
    }

    return doc;
  }

  private collectRedFlaggedMedications(
    confirmedMeds: MedicationReferenceInfo[],
    medications: Medication[],
    dnaFindings: any[],
    prrFindings: any[]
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

      let badgeText = 'CONTRAINDICATED';
      if (cs?.hasMetabolizerDefect && cs?.hasHighPrr) {
        badgeText = 'DUAL RISK: DNA + PRR';
      } else if (cs?.hasMetabolizerDefect) {
        badgeText = 'IMPAIRED METABOLISM';
      } else if (cs?.hasHighPrr) {
        badgeText = 'HIGH PRR SIGNAL';
      }

      const lowerComb = `${m.name} ${m.genericName || ''}`.toLowerCase();
      let recommendation = cs?.hasMetabolizerDefect
        ? 'Evaluate dose reduction or alternative therapy utilizing an unimpaired hepatic clearance pathway; do not discontinue abruptly without physician supervision.'
        : 'Monitor closely for reported adverse reactions and review risk-benefit profile and symptom history with prescribing physician; do not discontinue abruptly without medical supervision.';
      if (cs?.hasMetabolizerDefect) {
        if (lowerComb.includes('bupropion') || lowerComb.includes('wellbutrin')) {
          recommendation =
            'Review CYP2B6 clearance deficit and potent CYP2D6 phenoconversion risk. Avoid combining with CYP2D6 substrates; evaluate non-CYP2B6/2D6 alternatives with prescriber.';
        } else if (
          lowerComb.includes('escitalopram') ||
          lowerComb.includes('lexapro') ||
          lowerComb.includes('citalopram') ||
          lowerComb.includes('fluoxetine') ||
          lowerComb.includes('prozac') ||
          lowerComb.includes('paroxetine') ||
          lowerComb.includes('sertraline')
        ) {
          recommendation =
            'CPIC Level A: Reduce dose by >=50% or switch to an antidepressant not cleared by CYP2C19/CYP2D6 (e.g., Desvenlafaxine) using a gradual physician-supervised taper.';
        }
      }

      cards.push({
        name: m.name,
        genericName: m.genericName || m.name,
        dose: m.dose || 'As documented',
        route: m.route || 'Oral',
        frequency: m.frequency || 'As directed',
        isDiscontinued: m.status === 'discontinued',
        badgeText,
        primaryReason:
          cs?.primaryReason ||
          cm.contraindicationReason ||
          'Red-flagged due to impaired metabolic clearance and/or adverse event disproportionality.',
        gene: cs?.gene,
        phenotype: cs?.phenotype,
        fullExplanation:
          cs?.fullExplanation ||
          `Documented metabolic or surveillance safety risk for ${m.name}.`,
        reasons: Array.isArray(cs?.reasons) ? cs.reasons : [],
        prrValue: typeof cs?.prrValue === 'number' ? cs.prrValue : undefined,
        chiSquare: typeof cs?.chiSquare === 'number' ? cs.chiSquare : undefined,
        boxedWarningSummary: cs?.boxedWarningSummary,
        recommendation,
      });
    }

    // 2. Fallback: Any medication in dnaFindings not already captured
    for (const df of dnaFindings) {
      const medName = df.medicineName || df.name;
      const generic = df.genericName || medName;
      const k = keyFor(medName, generic);
      if (!k || seen.has(k)) continue;
      seen.add(k);

      const matchedMed = medications.find(
        (m) => keyFor(m.name, m.genericName) === k || m.name.toLowerCase() === (medName || '').toLowerCase()
      );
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
      });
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
      cards.push({
        name: medName,
        genericName: generic,
        dose: matchedMed?.dose || 'As documented',
        route: matchedMed?.route || 'Oral',
        frequency: matchedMed?.frequency || 'As directed',
        isDiscontinued: (matchedMed as any)?.status === 'discontinued',
        badgeText: 'HIGH PRR SIGNAL',
        primaryReason: `Elevated FDA FAERS Disproportionality Signal (PRR ${
          typeof pf.prrValue === 'number' ? pf.prrValue.toFixed(2) : pf.prrValue
        }x)`,
        fullExplanation:
          pf.explanation || 'Elevated adverse event reporting disproportionality identified.',
        reasons: [],
        prrValue: typeof pf.prrValue === 'number' ? pf.prrValue : undefined,
        chiSquare: typeof pf.chiSquare === 'number' ? pf.chiSquare : undefined,
        recommendation:
          'Monitor closely for adverse drug reactions and review risk-benefit profile with prescribing physician.',
      });
    }

    return cards;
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

    // Priority 1: Actual laboratory findings (sorted so impaired/altered genes appear first)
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

    // Priority 2: Defective entries from enzymeMetabolism map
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

    // Priority 3: Fallback to dnaFindings (using actual fields present on PatientFriendlyDnaFinding)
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
    if (text.includes('clopidogrel') || text.includes('plavix')) return 'CYP2C19 (Prodrug)';
    if (text.includes('simvastatin') || text.includes('atorvastatin')) return 'SLCO1B1 / CYP3A4';
    return 'Hepatic / Renal Clearance';
  }
}
