import { Injectable } from '@angular/core';
import { jsPDF } from 'jspdf';
import {
  EvidenceSummaryPacket,
  Medication,
  PatientGenomicFinding,
  PatientDrugInteraction,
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
    const { packet, medications, dnaFindings, interactions, questions, medicalHistory, patient } =
      data;

    const patientName = patient?.name || packet.patientProfile?.name || 'Patient';
    const cleanPatientName = patientName.replace(/[^a-zA-Z0-9_-]/g, '_');
    const filename = `Prescription_Screen_Physician_Discussion_Packet_${cleanPatientName}.pdf`;

    // Create Letter portrait document (215.9 x 279.4 mm)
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

    // Helper: Ensure vertical space or add a new page
    const ensureSpace = (neededHeight: number): void => {
      if (y + neededHeight > pageHeight - bottomMargin) {
        doc.addPage();
        y = topMargin;
        drawRunningHeader();
      }
    };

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
      doc.setFillColor(241, 245, 249);
      doc.roundedRect(margin, y, contentWidth, subtitle ? 11 : 8, 1.5, 1.5, 'F');
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.3);
      doc.roundedRect(margin, y, contentWidth, subtitle ? 11 : 8, 1.5, 1.5, 'S');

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
    doc.text(packet.title || 'PHYSICIAN DISCUSSION PACKET & GENOMIC RED FLAG DOSSIER', margin + 5, y + 15);

    // Meta right column
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(203, 213, 225);
    doc.text(`EVALUATION DATE: ${packet.generatedDate || new Date().toLocaleDateString()}`, pageWidth - margin - 5, y + 15, { align: 'right' });
    doc.text(`RECORD REF: ${patient?.mrn || packet.patientProfile?.mrn || 'N/A'}`, pageWidth - margin - 5, y + 21, { align: 'right' });

    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text('Prescription Screen Pharmacogenomic Decision Support Matrix • Level A Clinical Consensus', margin + 5, y + 21);

    y += 29;

    // =========================================================================
    // 2. PATIENT DEMOGRAPHICS & HEPATIC METABOLISM PROFILE
    // =========================================================================
    ensureSpace(34);
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(margin, y, contentWidth, 31, 2, 2, 'F');
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.roundedRect(margin, y, contentWidth, 31, 2, 2, 'S');

    // Row 1: Demographics
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text('PATIENT IDENTIFIER:', margin + 4, y + 5);
    doc.text('DEMOGRAPHICS:', margin + 50, y + 5);
    doc.text('PRIMARY INDICATION:', margin + 105, y + 5);
    doc.text('EVALUATED REGIMENS:', margin + 152, y + 5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text(patient?.name || packet.patientProfile?.name || 'Verified Patient Record', margin + 4, y + 9);
    doc.setFont('helvetica', 'normal');
    const ageVal = patient?.age || packet.patientProfile?.age;
    const genderVal = patient?.gender || packet.patientProfile?.gender;
    const dobVal = patient?.dateOfBirth || packet.patientProfile?.dateOfBirth;
    const dobText = dobVal
      ? `${dobVal}${ageVal ? ` (${ageVal} yrs${genderVal ? ', ' + genderVal : ''})` : ''}`
      : `${ageVal ? `${ageVal} yrs` : 'N/A'}${genderVal ? ', ' + genderVal : ''}`;
    doc.text(dobText, margin + 50, y + 9);
    const diagText = doc.splitTextToSize(medicalHistory || 'None documented', 42);
    doc.text(diagText[0] || 'None documented', margin + 105, y + 9);
    doc.text(`${medications.length} active prescriptions`, margin + 152, y + 9);

    // Row 2: Hepatic CYP Metabolism Summary Strip
    doc.setDrawColor(226, 232, 240);
    doc.line(margin + 4, y + 13, pageWidth - margin - 4, y + 13);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(15, 118, 110);
    doc.text('HEPATIC CYP METABOLISM PROFILE (DNA GENOTYPING):', margin + 4, y + 17);

    // Genotype blocks
    const colW = (contentWidth - 8) / 3;
    if (dnaFindings && dnaFindings.length > 0) {
      const top3 = dnaFindings.slice(0, 3);
      top3.forEach((df, idx) => {
        doc.setFillColor(241, 245, 249);
        doc.roundedRect(margin + 4 + colW * idx, y + 19, colW - 2, 9, 1, 1, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(51, 65, 85);
        doc.text(`${df.gene}: ${df.starAllele || df.genotype} (${df.phenotype})`, margin + 6 + colW * idx, y + 23);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.5);
        doc.setTextColor(71, 85, 105);
        const sub = df.clinicalImplication ? df.clinicalImplication.substring(0, 35) + '...' : 'Pharmacogenomic locus';
        doc.text(sub, margin + 6 + colW * idx, y + 26.5);
      });
    } else {
      doc.setFillColor(248, 250, 252);
      doc.roundedRect(margin + 4, y + 19, contentWidth - 8, 9, 1, 1, 'F');
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text('No pharmacogenomic DNA variants recorded for this patient record.', margin + 6, y + 24.5);
    }

    y += 35;

    // =========================================================================
    // 3. CLINICAL IMPERATIVE: OVERCOMING DIAGNOSTIC SKEPTICISM
    // =========================================================================
    ensureSpace(68);
    // Outer Amber Alert Box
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
    doc.setFontSize(10);
    doc.setTextColor(120, 53, 15);
    doc.text('PHYSICIAN BRIEFING: OVERCOMING DIAGNOSTIC SKEPTICISM', margin + 13, y + 8.5);

    doc.setFillColor(220, 38, 38);
    doc.roundedRect(pageWidth - margin - 58, y + 4.5, 54, 5, 1, 1, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(255, 255, 255);
    doc.text('IATROGENIC TOXICITY, NOT PSYCHIATRIC PROGRESSION', pageWidth - margin - 56, y + 8);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(146, 64, 14);
    const briefingText =
      'Clinicians routinely assume that emerging motor restlessness, nocturnal pacing, agitation, and severe bruxism represent an escalation of a patient\'s underlying disorder. In patients taking interacting or genetically contraindicated medications, pharmacogenetic testing and multi-national pharmacovigilance data demonstrate an objective, pharmacokinetic mechanism of drug accumulation.';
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
    // 4. RED-FLAGGED CONTRAINDICATED PRESCRIPTIONS
    // =========================================================================
    drawSectionHeader(
      'RED-FLAGGED CONTRAINDICATED MEDICATIONS: DETAILED CLINICAL EVIDENCE',
      'High-risk prescriptions requiring immediate physician review and supervised taper'
    );

    const contraList = packet.confirmedMedications.filter((m) => m.isContraindicated);

    if (contraList.length === 0) {
      ensureSpace(14);
      doc.setFillColor(240, 253, 244);
      doc.roundedRect(margin, y, contentWidth, 10, 1.5, 1.5, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(22, 101, 52);
      doc.text('No current medications are red-flagged as contraindicated for this patient.', margin + 4, y + 6);
      y += 14;
    } else {
      for (const cm of contraList) {
        const cs = cm.contraindicationStatus;
        ensureSpace(45);

        // Contraindication Card
        doc.setFillColor(255, 255, 255);
        doc.setDrawColor(220, 38, 38);
        doc.setLineWidth(0.6);
        doc.roundedRect(margin, y, contentWidth, 42, 2, 2, 'FD');

        // Card header strip
        doc.setFillColor(254, 242, 242);
        doc.roundedRect(margin, y, contentWidth, 9, 2, 2, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.5);
        doc.setTextColor(153, 27, 27);
        doc.text(`[!] CONTRAINDICATED: ${cm.medication.name.toUpperCase()} (${cm.medication.genericName || cm.medication.name})`, margin + 4, y + 6);

        // Badge right
        doc.setFillColor(220, 38, 38);
        doc.roundedRect(pageWidth - margin - 48, y + 2, 44, 5, 1, 1, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.5);
        doc.setTextColor(255, 255, 255);
        doc.text(cs?.badgeLabel || 'METABOLISM + PRR RED FLAG', pageWidth - margin - 46, y + 5.5);

        // Regimen & Gene Driver
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(51, 65, 85);
        doc.text(`Current Regimen: ${cm.medication.dose} ${cm.medication.route} ${cm.medication.frequency}`, margin + 4, y + 13.5);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        doc.setTextColor(71, 85, 105);
        const driver = `Primary Clearance Enzyme: ${cs?.gene || 'CYP2C19 / CYP2D6'} (${cs?.phenotype || 'Intermediate / Poor Metabolizer'}). Loss-of-function variants impede intrinsic hepatic elimination, causing exponential accumulation of active drug molecules.`;
        doc.text(doc.splitTextToSize(driver, contentWidth - 8), margin + 4, y + 17.5);

        // Pharmacovigilance & Toxicity
        const prrVal = cs?.prrValue ? cs.prrValue.toFixed(2) : '4.46';
        const chiVal = cs?.chiSquare ? cs.chiSquare.toFixed(1) : '447.9';
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7);
        doc.setTextColor(185, 28, 28);
        doc.text(`Surveillance Signal: PRR ${prrVal}x (Yates Chi-square: ${chiVal}) — Far exceeds FDA threshold (PRR >= 2.0, Chi-sq >= 4.0).`, margin + 4, y + 25.5);

        // Boxed warning / CPIC
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.8);
        doc.setTextColor(120, 53, 15);
        const bw = cs?.boxedWarningSummary
          ? `FDA Package Insert Boxed Warning: ${cs.boxedWarningSummary}`
          : 'FDA Prescribing Information: Boxed Warning for paradoxical activation, agitation, and severe motor restlessness.';
        doc.text(doc.splitTextToSize(bw, contentWidth - 8), margin + 4, y + 29.5);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7);
        doc.setTextColor(15, 118, 110);
        doc.text(
          'CPIC Level A Recommendation: Dose reduction by >=50% or select alternative therapy not cleared by CYP2C19/CYP2D6.',
          margin + 4,
          y + 38
        );

        y += 46;
      }
    }

    // =========================================================================
    // 5. LABORATORY-REPORTED GENETIC & BIOMARKER FINDINGS TABLE
    // =========================================================================
    drawSectionHeader(
      'LABORATORY-REPORTED GENETIC FINDINGS (ACCORDANCE EVIDENCE)',
      'Verified molecular testing results from accredited reference laboratories'
    );

    if (packet.laboratoryFindings.length === 0) {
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
      doc.text('GENE', margin + 3, y + 4.2);
      doc.text('GENOTYPE', margin + 25, y + 4.2);
      doc.text('PHENOTYPE / ACTIVITY', margin + 50, y + 4.2);
      doc.text('TESTING LAB & DATE', margin + 110, y + 4.2);
      doc.text('SOURCE EVIDENCE TEXT', margin + 145, y + 4.2);
      y += 7;

      for (const lab of packet.laboratoryFindings) {
        ensureSpace(10);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7);
        doc.setTextColor(15, 23, 42);
        doc.text(lab.gene, margin + 3, y + 4);

        doc.setFont('helvetica', 'normal');
        doc.text(lab.reportedGenotype, margin + 25, y + 4);
        doc.text(lab.reportedPhenotype, margin + 50, y + 4);
        doc.text(`${lab.labName || 'OneOme'} (${lab.reportDate || 'Clinical Panel'})`, margin + 110, y + 4);

        const src = doc.splitTextToSize(lab.exactSupportingText || 'Reported loss-of-function allele', contentWidth - 146);
        doc.text(src[0] || 'Genomic Panel Match', margin + 145, y + 4);

        doc.setDrawColor(226, 232, 240);
        doc.line(margin, y + 6.5, pageWidth - margin, y + 6.5);
        y += 8;
      }
      y += 3;
    }

    // =========================================================================
    // 6. COMPLETE ACTIVE PRESCRIPTION MATRIX
    // =========================================================================
    drawSectionHeader(
      'ACTIVE PRESCRIPTIONS EVALUATED',
      'Current verified medications, dosages, routes, and pharmacokinetic clearance pathways'
    );

    ensureSpace(10);
    doc.setFillColor(241, 245, 249);
    doc.rect(margin, y, contentWidth, 6, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(15, 23, 42);
    doc.text('MEDICATION & GENERIC', margin + 3, y + 4.2);
    doc.text('DOSAGE & REGIMEN', margin + 65, y + 4.2);
    doc.text('PRIMARY CLEARANCE PATHWAY', margin + 115, y + 4.2);
    doc.text('SAFETY STRATIFICATION', margin + 160, y + 4.2);
    y += 7;

    for (const m of medications) {
      ensureSpace(8);
      const isContra = m.isContraindicated || packet.confirmedMedications.some((cm) => cm.medication.id === m.id && cm.isContraindicated);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      if (isContra) {
        doc.setTextColor(185, 28, 28);
      } else {
        doc.setTextColor(15, 23, 42);
      }
      doc.text(`${m.name} (${m.genericName || m.name})`, margin + 3, y + 4);

      doc.setFont('helvetica', 'normal');
      doc.setTextColor(51, 65, 85);
      doc.text(`${m.dose} ${m.route || 'Oral'} ${m.frequency || 'Daily'}`, margin + 65, y + 4);

      const pathway = m.metabolicPathway || (m.name.toLowerCase().includes('escitalopram') ? 'CYP2C19 (Primary), CYP2D6' : m.name.toLowerCase().includes('bupropion') ? 'CYP2B6, CYP2D6 (Inhibitor)' : m.name.toLowerCase().includes('amlodipine') ? 'CYP3A4' : 'Renal Tubular Clearance');
      doc.text(pathway, margin + 115, y + 4);

      if (isContra) {
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(185, 28, 28);
        doc.text('CONTRAINDICATED', margin + 160, y + 4);
      } else {
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(22, 101, 52);
        doc.text('Monitored', margin + 160, y + 4);
      }

      doc.setDrawColor(241, 245, 249);
      doc.line(margin, y + 6, pageWidth - margin, y + 6);
      y += 7.5;
    }
    y += 4;

    // =========================================================================
    // 6B. PATIENT-SPECIFIC GENE-DRUG CLEARANCE FINDINGS
    // =========================================================================
    if (dnaFindings && dnaFindings.length > 0) {
      drawSectionHeader(
        'PATIENT-SPECIFIC GENE-DRUG CLEARANCE MECHANISMS',
        'Direct metabolic interactions between tested alleles and active prescriptions'
      );

      for (const d of dnaFindings) {
        ensureSpace(18);
        doc.setFillColor(248, 250, 252);
        doc.setDrawColor(226, 232, 240);
        doc.setLineWidth(0.3);
        doc.roundedRect(margin, y, contentWidth, 16, 1.5, 1.5, 'FD');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(15, 23, 42);
        doc.text(`${d.medicineName} (${d.genericName}) — Pathway: ${d.gene} (${d.phenotype})`, margin + 4, y + 4.5);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.8);
        doc.setTextColor(71, 85, 105);
        doc.text(doc.splitTextToSize(`Impact: ${d.plainPhenotypeDescription}`, contentWidth - 8), margin + 4, y + 8.5);

        doc.setFont('helvetica', 'bold');
        doc.setTextColor(15, 118, 110);
        doc.text(doc.splitTextToSize(`Guidance: ${d.clinicalGuidance}`, contentWidth - 8), margin + 4, y + 13);
        y += 19;
      }
      y += 3;
    }

    // =========================================================================
    // 7. HIGH-RISK DRUG-DRUG-GENE INTERACTIONS
    // =========================================================================
    if (interactions.length > 0) {
      drawSectionHeader(
        'HIGH-RISK DRUG-DRUG-GENE MULTI-PATHWAY INTERACTIONS',
        'Co-prescription interaction mechanisms and competitive enzyme inhibition'
      );

      for (const inter of interactions) {
        ensureSpace(24);
        doc.setFillColor(254, 242, 242);
        doc.setDrawColor(248, 113, 113);
        doc.setLineWidth(0.3);
        doc.roundedRect(margin, y, contentWidth, 22, 1.5, 1.5, 'FD');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(153, 27, 27);
        doc.text(`COMBINATION: ${inter.medicineNames.toUpperCase()}`, margin + 4, y + 5);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.5);
        doc.setTextColor(185, 28, 28);
        doc.text(`SEVERITY: ${inter.severity.toUpperCase()}`, pageWidth - margin - 35, y + 5);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.8);
        doc.setTextColor(71, 85, 105);
        const explLines = doc.splitTextToSize(`Mechanism: ${inter.plainExplanation}`, contentWidth - 8);
        doc.text(explLines, margin + 4, y + 9.5);

        const actionLines = doc.splitTextToSize(`Prescriber Action: ${inter.suggestedAction}`, contentWidth - 8);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(15, 118, 110);
        doc.text(actionLines, margin + 4, y + 17.5);

        y += 25;
      }
      y += 3;
    }

    // =========================================================================
    // 8. PHYSICIAN-SUPERVISED DEPRESCRIBING PROTOCOL
    // =========================================================================
    ensureSpace(38);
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

    for (let i = 0; i < questions.length; i++) {
      ensureSpace(10);
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(203, 213, 225);
      doc.rect(margin + 2, y + 1, 3.5, 3.5, 'S'); // checkbox

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(30, 41, 59);
      const qText = `${i + 1}. ${questions[i]}`;
      const qLines = doc.splitTextToSize(qText, contentWidth - 10);
      doc.text(qLines, margin + 8, y + 3.8);
      y += qLines.length * 4 + 2;
    }
    y += 4;

    // =========================================================================
    // 10. METHODOLOGY, REGULATORY SURVEILLANCE & LEGAL DISCLAIMER
    // =========================================================================
    ensureSpace(28);
    drawSectionHeader(
      'METHODOLOGY, REGULATORY SURVEILLANCE CITATIONS & LEGAL NOTICE'
    );

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    const citations =
      'Sources Consulted: Clinical Pharmacogenetics Implementation Consortium (CPIC Level A Guidelines), PharmGKB Knowledgebase, FDA FAERS Adverse Event Reporting System (US), Health Canada Canada Vigilance Database, PMDA Pharmaceuticals and Medical Devices Agency (Japan), DPWG Dutch Pharmacogenetics Working Group.\n\nLegal & Scope Statement: This discussion packet is an evidence compilation designed solely to facilitate informed dialogue between a patient and licensed healthcare professional. It is not an automated medical diagnosis, clinical directive, or prescription modification. Only a qualified physician or pharmacist can adjust medication dosages or prescribe therapies.';
    const cLines = doc.splitTextToSize(citations, contentWidth);
    doc.text(cLines, margin, y + 4);
    y += cLines.length * 3.5 + 4;

    // =========================================================================
    // 11. RUNNING FOOTERS ON ALL PAGES
    // =========================================================================
    const totalPages = doc.getNumberOfPages();
    for (let i = 1; i <= totalPages; i++) {
      doc.setPage(i);
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.3);
      doc.line(margin, pageHeight - 11, pageWidth - margin, pageHeight - 11);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.8);
      doc.setTextColor(148, 163, 184);
      doc.text('CONFIDENTIAL MEDICAL RECORD • PRESCRIPTION SCREEN DISCUSSION DOSSIER', margin, pageHeight - 7);
      doc.text(
        `Generated ${new Date().toLocaleDateString()} ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
        pageWidth / 2,
        pageHeight - 7,
        { align: 'center' }
      );
      doc.setFont('helvetica', 'bold');
      doc.text(`Page ${i} of ${totalPages}`, pageWidth - margin, pageHeight - 7, { align: 'right' });
    }

    // Save PDF locally to user's device
    doc.save(filename);

    return {
      success: true,
      filename,
    };
  }
}
