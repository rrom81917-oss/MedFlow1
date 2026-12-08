// features/doctor/state/ConsultationProvider.jsx
// The doctor workspace state: everything the Doctor (OPD consultation), IPD (ward rounds) and Discharge views share -
// selected patient, symptom/exam/AI-diagnosis/prescription drafts, referral + discharge wizard state and their handlers.
// Moved verbatim from App.jsx (refactor Phase 5g); behaviour is unchanged - it now lives in a provider instead of the app shell.
import { createContext, useContext, useState, useEffect, useRef } from 'react';
import { extractImageFindings, groqChat, describeImage } from '../../../services/ai';
import { uploadImageToStorage } from '../../../services/supabase/storageService';
import { insertLabOrders } from '../../../services/supabase/patientRepo';
import { showToast, VoiceField } from '../../../shared/ui';
import { splitHistory, buildSymptomsLine } from '../../../domain/history';
import { getMedProgress, parseDurationDays } from '../../../domain/medications';
import { getLatestVitals, getNoteType, getMedGivenStats } from '../../../domain/patientAccess';
import { buildWhatsappLink } from '../../../shared/utils/whatsapp';
import { getTestCategory } from '../../../domain/labTests';
import { bridgeFetch } from '../../../lib/bridgeApi';
import { ArrowRight } from 'lucide-react';
import { useIpdOrders } from '../../ipd';
import { useDutyDoctor } from '../../../shared/hooks/useDutyDoctor';
import { useAuth, useHospitalSettings, useWorkspace, usePatients, usePatientActions } from '../../../providers';

const ConsultationContext = createContext(null);

export function ConsultationProvider({ children }) {
  const { currentRole } = useAuth();
  const { hospitalInfo, getDeptInfo, getDoctorListForDept, getPatientDoctor, loggedDoctor, doctorCanSee } = useHospitalSettings();
  const {
    doctorTabDoctorFilter,
    ipdDoctorFilter,
    setIpdActiveDayMap,
    setShowWardModal,
    setSelectedWardForAdmission,
    admissionSelectedDept,
    setAdmissionSelectedDept,
    admissionSelectedDoctor,
    setAdmissionSelectedDoctor,
    setActiveTab,
  } = useWorkspace();
  const patients = usePatients();
  const { setPatients, updatePatientInDb } = usePatientActions();
  const { getActiveIpdDay, saveIpdDailyOrders } = useIpdOrders();
  const { resolveDutyDoctor } = useDutyDoctor();

  // Exam & Investigation Suggestion State
  const [aiExamLoading, setAiExamLoading] = useState(false);

  const [aiExamError, setAiExamError] = useState('');

  const [examSuggestions, setExamSuggestions] = useState(null);

  const [selectedNegativeHistory, setSelectedNegativeHistory] = useState([]);

  const [selectedInvestigations, setSelectedInvestigations] = useState([]);

  const [examValues, setExamValues] = useState({});

  const [manualInvestigation, setManualInvestigation] = useState('');

  const runExamSuggestionEngine = async () => {
    if (selectedSymptoms.length === 0 && !manualHistory) return;
    setAiExamLoading(true);
    setAiExamError('');
    setExamSuggestions(null);

    const symNames = selectedSymptoms
      .map((s) => {
        const d = symptomDurations[s.id];
        return d && d.num ? `${s.name} (x ${d.num} ${d.unit})` : s.name;
      })
      .join(', ');

    const combinedImagesForExam = [...clinicalImages, ...(activePatient?.labImages || [])];
    let examImageFindings = '';
    if (combinedImagesForExam.length > 0) {
      examImageFindings = await extractImageFindings(combinedImagesForExam);
    }

    const examPromptText = `

You are a multi-disciplinary panel of senior consultants — General Medicine, Cardiology, Nephrology, Rhematology, Respiratory Meicine, Oncology , General Surgery, Obstetrics & Gynecology, Pediatrics, Orthopedics, ENT, Dermatology, Psychiatry, and Emergency Medicine — reasoning together as a single expert AI. Apply whichever specialty the presenting complaint and symptoms actually belong to, at full specialist depth — do not default to general medicine reasoning for an OBG, surgical, pediatric, or psychiatric case. For obstetric/gynecological presentations specifically, reason to the standard of Williams Obstetrics, Dutta's Textbook of Obstetrics, and Shaw's Textbook of Gynecology (gravida/para status, gestational age, obstetric red flags, standard antenatal/intrapartum/postnatal workups). Based on the patient data below, suggest relevant clinical documentation to help the doctor complete a thorough workup.

Patient Profile: ${activePatient?.age}, ${activePatient?.gender}, ${activePatient?.occupation}.
Chief Complaint: ${activePatient?.complaint}.
Selected Clinical Findings & Symptoms: ${symNames || 'None selected'}.
Doctor's Manual History: ${manualHistory || 'Not provided'}.
Previous History (Past Illness/Surgery/Medications): ${previousHistory || 'Not provided'}.
Family History: ${familyHistory || 'Not provided'}.
Previous Visit Discharge Summary (if follow-up case): ${activePatient?.visitHistory?.length > 0 ? activePatient.visitHistory[activePatient.visitHistory.length - 1].dischargeSummary || 'Not available' : 'First visit / not applicable'}.
Vitals: ${activePatient?.vitals ? `BP ${activePatient.vitals.bp} mmHg, Pulse ${activePatient.vitals.pulse} bpm, Temp ${activePatient.vitals.temp}°F, SpO2 ${activePatient.vitals.spo2}%` : 'Not recorded'}.
${examImageFindings ? `Radiology/Clinical Image Findings (extracted by vision AI): ${examImageFindings}` : ''}

Suggest:
1. "negativeHistory" - relevant negative history points a doctor should ask/document to rule out differentials — give each as a short NEUTRAL symptom/history name WITHOUT any "Denies"/"No" wording (e.g. "Hemoptysis", "Recent trauma", "Weight loss", "Smoking"), because the doctor will mark each one as Present or Ruled Out.
2. "investigations" - standard relevant investigations to order for this presentation.
3. "generalExamination" - relevant general examination parameters to check, each with its normal reference value/range.
4. "systemicExamination" - relevant systemic examination parameters to check, each with its normal reference value/range.

Return 4-8 items per category, kept concise and clinically relevant to the case above.

You MUST return your response as a valid JSON object matching exactly this schema (no markdown ticks):
{
  "negativeHistory": ["...", "..."],
  "investigations": ["...", "..."],
  "generalExamination": [{"name": "Pallor", "normalRange": "Absent"}],
  "systemicExamination": [{"name": "CVS - S1S2", "normalRange": "Normal, no murmurs"}]
}
`;

    try {
      const response = await groqChat({
        model: 'openai/gpt-oss-120b',
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: 'You are an expert clinical assistant. Always respond with valid JSON only.' },
          { role: 'user', content: examPromptText },
        ],
      });

      if (!response.ok) {
        setAiExamError(`Server error: ${response.status} ${response.statusText}`);
        setAiExamLoading(false);
        return;
      }

      const data = await response.json();
      const resultText = data.choices?.[0]?.message?.content;

      if (resultText) {
        const parsed = JSON.parse(resultText);
        setExamSuggestions(parsed);
      } else {
        setAiExamError('AI Engine returned an empty response.');
      }
    } catch (error) {
      console.error('Grok API Error:', error);
      setAiExamError('Failed to fetch exam suggestions. Please try again.');
    } finally {
      setAiExamLoading(false);
    }
  };

  const toggleInvestigation = (item) => {
    setSelectedInvestigations((prev) => (prev.includes(item) ? prev.filter((i) => i !== item) : [...prev, item]));
  };

  const addManualInvestigation = () => {
    const val = manualInvestigation.trim();
    if (!val) return;
    if (!selectedInvestigations.includes(val)) {
      setSelectedInvestigations((prev) => [...prev, val]);
    }
    setManualInvestigation('');
  };

  const removeInvestigation = (item) => {
    setSelectedInvestigations((prev) => prev.filter((i) => i !== item));
  };

  const setExamValue = (name, value) => {
    setExamValues((prev) => ({ ...prev, [name]: value }));
  };

  const buildFinalExamValues = () => {
    const final = { ...examValues };
    (examSuggestions?.generalExamination || []).forEach((param) => {
      if (!final[param.name] || !final[param.name].trim()) {
        final[param.name] = param.normalRange || 'Normal';
      }
    });
    (examSuggestions?.systemicExamination || []).forEach((param) => {
      if (!final[param.name] || !final[param.name].trim()) {
        final[param.name] = param.normalRange || 'Normal';
      }
    });
    return final;
  };

  // indoor keywords for medications and procedures that require admission

  const IV_KEYWORDS = [
    'inj.',
    'inj ',
    'injection',
    ' iv ',
    'i.v.',
    'intravenous',
    'infusion',
    'drip',
    'iv fluid',
    'ivf',
    'blood transfusion',

    // Surgical & Major Procedures
    'surgery',
    'surgical',
    'operation',
    'ot',
    'suturing',
    'stitch',
    'incision',
    'drainage',
    'biopsy',
    'excise',
    'excision',

    // OBGYN & Delivery
    'delivery',
    'lscs',
    'c-section',
    'caesar',
    'abortion',
    'mvr',
    'dilation',
    'curettage',
    'd&c',
    'episiotomy',

    // Orthopedics
    'fracture',
    'reduction',
    'plaster',
    'pop',
    'slab',
    'casting',
    'nailing',
    'plating',
    'implant',
    'arthroscopy',
    'joint replacement',

    // Ophthalmology & ENT
    'cataract',
    'iols',
    'lasik',
    'glaucoma surgery',
    'tympanoplasty',
    'septoplasty',
    'tonsillectomy',
    'mastoidectomy',
    'fess',
    'foreign body removal',

    // General IPD Triggers / Monitoring
    'admission',
    'ipd',
    'observation',
    'catheter',
    'rt insertion',
    "ryle's tube",
    'icustay',
    'icu',
  ];

  const requiresIVAdmission = (meds = [], procedures = []) => {
    const medsFlag = meds.some((m) => {
      const text = `${m.name} ${m.note || ''} ${m.dosage || ''}`.toLowerCase();
      return IV_KEYWORDS.some((kw) => text.includes(kw));
    });
    const procFlag = procedures.some((pr) => {
      const text = `${pr.text || pr.name || ''}`.toLowerCase();
      return IV_KEYWORDS.some((kw) => text.includes(kw));
    });
    return medsFlag || procFlag;
  };

  const ipdPatientMatchesFilters = (p) => {
    if (!doctorCanSee(p)) return false;
    if (ipdDeptFilter !== 'All' && p.department !== ipdDeptFilter) return false;
    const effectiveDoctor = p.ipdDoctorName || getDeptInfo(p.department).doctorName;
    if (!loggedDoctor && ipdDoctorFilter !== 'All' && effectiveDoctor !== ipdDoctorFilter) return false;
    return true;
  };

  const [clinicalImages, setClinicalImages] = useState([]);

  const handleImageUpload = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    for (const file of files) {
      const id = Date.now() + Math.random();
      let url = await uploadImageToStorage(file, 'clinical');
      if (!url) {
        showToast(
          'Image upload to storage failed. Using a local copy for this session. Please check the "patient-images" bucket and its upload policy.'
        );
        url = URL.createObjectURL(file);
      }
      setClinicalImages((prev) => [...prev, { id, name: file.name, dataUrl: url, findings: '', analyzing: true }]);
      try {
        const findings = await describeImage(file);
        setClinicalImages((prev) => prev.map((im) => (im.id === id ? { ...im, findings, analyzing: false } : im)));
      } catch (err) {
        console.error('Image analysis failed:', err);
        setClinicalImages((prev) => prev.map((im) => (im.id === id ? { ...im, analyzing: false, findingsError: true } : im)));
      }
    }
  };

  const analyzeClinicalImage = async (id) => {
    const img = clinicalImages.find((im) => im.id === id);
    if (!img) return;
    setClinicalImages((prev) => prev.map((im) => (im.id === id ? { ...im, analyzing: true, findingsError: false } : im)));
    try {
      const findings = await describeImage(img.dataUrl);
      setClinicalImages((prev) => prev.map((im) => (im.id === id ? { ...im, findings, analyzing: false } : im)));
    } catch (err) {
      console.error(err);
      setClinicalImages((prev) => prev.map((im) => (im.id === id ? { ...im, analyzing: false, findingsError: true } : im)));
    }
  };

  const updateClinicalImageFindings = (id, text) => {
    setClinicalImages((prev) => prev.map((im) => (im.id === id ? { ...im, findings: text } : im)));
  };

  const removeClinicalImage = (id) => {
    setClinicalImages((prev) => prev.filter((img) => img.id !== id));
  };

  const [isListening, setIsListening] = useState(false);

  const [negativeHistoryAnswers, setNegativeHistoryAnswers] = useState({});

  const NEG_PREFIX_RE = /^(denies|no history of|no)\s+/i;

  const baseHistoryName = (item) => item.replace(NEG_PREFIX_RE, '').trim();

  const negHistoryText = (item) => `Denies ${baseHistoryName(item)}`;

  const posHistoryText = (item) => `H/o ${baseHistoryName(item)}`;

  const addPreviousHistoryItem = (text) =>
    setPreviousHistory((prev) => {
      const parts = splitHistory(prev);
      return parts.includes(text) ? prev : [...parts, text].join('; ');
    });

  const removePreviousHistoryItem = (text) =>
    setPreviousHistory((prev) =>
      splitHistory(prev)
        .filter((s) => s !== text)
        .join('; ')
    );

  // yes = Present -> Previous History | no = Ruled Out -> Negative History | same button fari dabavo = clear
  const setNegativeHistoryAnswer = (item, answer) => {
    const current = negativeHistoryAnswers[item];
    const neg = negHistoryText(item);
    const pos = posHistoryText(item);

    // pehlano answer undo
    if (current === 'yes') removePreviousHistoryItem(pos);
    if (current === 'no') setSelectedNegativeHistory((list) => list.filter((i) => i !== neg));

    if (current === answer) {
      setNegativeHistoryAnswers((prev) => {
        const next = { ...prev };
        delete next[item];
        return next;
      });
      return;
    }

    if (answer === 'yes') addPreviousHistoryItem(pos);
    if (answer === 'no') setSelectedNegativeHistory((list) => (list.includes(neg) ? list : [...list, neg]));
    setNegativeHistoryAnswers((prev) => ({ ...prev, [item]: answer }));
  };

  const startVoiceInput = () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      showToast('Voice input is not supported in this browser. Please use Chrome.');
      return;
    }
    const recognition = new SpeechRecognition();
    recognition.lang = 'en-IN';
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.onstart = () => setIsListening(true);
    recognition.onend = () => setIsListening(false);
    recognition.onerror = () => setIsListening(false);
    recognition.onresult = (event) => {
      const transcript = event.results[0][0].transcript;
      setManualHistory((prev) => (prev ? `${prev} ${transcript}` : transcript));
    };
    recognition.start();
  };

  // 'OPD' | 'Emergency'
  const [doctorVisitTypeFilter, setDoctorVisitTypeFilter] = useState('All');

  // NEW: referral queue helper — badha patients mathi pending/active referrals collect kare
  // Only the doctor / department the referral was sent to may see it, answer it or take the transfer.
  const isReferralForMe = (ref) => {
    if (loggedDoctor) return ref.toDoctor ? ref.toDoctor === loggedDoctor : getDoctorListForDept(ref.toDept).some((d) => d.name === loggedDoctor);
    if (doctorDeptFilter === 'All' || ref.toDept !== doctorDeptFilter) return false; // pick your department first
    return !ref.toDoctor || doctorTabDoctorFilter === 'All' || ref.toDoctor === doctorTabDoctorFilter;
  };

  const getReferralQueue = () => {
    const list = [];
    patients.forEach((p) => {
      (p.referrals || []).forEach((ref) => {
        if (ref.status !== 'Pending' && ref.status !== 'Transfer Recommended') return;
        if (!isReferralForMe(ref)) return;
        list.push({ patient: p, referral: ref });
      });
    });
    return list;
  };

  const [doctorDeptFilter, setDoctorDeptFilter] = useState('All');

  const [doctorQueueSearch, setDoctorQueueSearch] = useState('');

  const [ipdSearch, setIpdSearch] = useState('');

  const [ipdWardFilter, setIpdWardFilter] = useState('All');

  const [ipdDeptFilter, setIpdDeptFilter] = useState('All');

  const [ipdReferralPatientId, setIpdReferralPatientId] = useState(null);

  const [ipdWardSearch, setIpdWardSearch] = useState('');

  const [ipdEditingDateFor, setIpdEditingDateFor] = useState(null);

  // dayId whose date is being edited
  const [ipdMedInputs, setIpdMedInputs] = useState({});

  // { [patientId]: { name, dosage, duration } }
  const [ipdExpandedIds, setIpdExpandedIds] = useState({});

  // { [patientId]: boolean } - toggle full card details
  const [ipdAdviceInputs, setIpdAdviceInputs] = useState({});

  // { [patientId]: adviceText }
  const [ipdProcedureInputs, setIpdProcedureInputs] = useState({});

  // { [patientId]: { bp, pulse, temp, spo2 } }
  const [ipdInvestigationInputs, setIpdInvestigationInputs] = useState({});

  // { [patientId]: string }
  const [deliveryFormInputs, setDeliveryFormInputs] = useState({});

  // --- Discharge Modal State ---
  const [showDischargeModal, setShowDischargeModal] = useState(false);

  const [dischargeStep, setDischargeStep] = useState(1);

  const [dischargePatient, setDischargePatient] = useState(null);

  const [dischargeOutcome, setDischargeOutcome] = useState('');

  const [consentGiverName, setConsentGiverName] = useState('');

  const [consentRelation, setConsentRelation] = useState('');

  const [consentMobile, setConsentMobile] = useState('');

  const [consentReason, setConsentReason] = useState('');

  const [dischargeSummary, setDischargeSummary] = useState('');

  const [dischargeSummaryLoading, setDischargeSummaryLoading] = useState(false);

  const [dischargeSummaryError, setDischargeSummaryError] = useState('');

  const [referredHospital, setReferredHospital] = useState('');

  // true once the doctor chose "write manually" - a late AI answer / error must not overwrite or hide it
  const manualSummaryRef = useRef(false);

  const [dischargeMedsDraft, setDischargeMedsDraft] = useState([]);

  const [dischargeExtraMed, setDischargeExtraMed] = useState({ name: '', dosage: '1-0-1', days: '' });

  // Doctor Panel State
  const [selectedPatientId, setSelectedPatientId] = useState(null);

  const [consultStep, setConsultStep] = useState('history');

  // Symptoms & AI Diagnosis State
  const [symptomSearch, setSymptomSearch] = useState('');

  const [selectedSymptoms, setSelectedSymptoms] = useState([]);

  const [symptomFilter, setSymptomFilter] = useState('All');

  const [aiLoading, setAiLoading] = useState(false);

  const [aiResult, setAiResult] = useState(null);

  const [aiError, setAiError] = useState('');

  const [selectedDdx, setSelectedDdx] = useState([]);

  const [selectedAiLabs, setSelectedAiLabs] = useState([]);

  // Lab priority: null = not chosen yet (the doctor MUST pick Routine / Urgent before sending to lab)
  const [labPriority, setLabPriority] = useState(null);

  const [ipdLabPriority, setIpdLabPriority] = useState({}); // { [patientId]: 'Routine' | 'Urgent' }

  // One lab_orders row per NEW test (dashboard feed). Best effort - never blocks the clinical flow.
  const recordLabOrders = (patient, tests, priority) => {
    const fresh = (tests || []).filter((t) => !(patient.investigationsOrdered || []).includes(t));
    if (!currentRole?.hospitalId || fresh.length === 0) return;
    insertLabOrders(
      fresh.map((t) => ({
        hospital_id: currentRole.hospitalId,
        patient_id: patient.dbId,
        test_name: t,
        priority,
        ordered_by: currentRole?.userName || '',
      }))
    ).then(({ error }) => {
      if (error) console.warn('lab_orders insert:', error.message);
    });
  };

  // Manual History & Duration Tracking State
  const [manualHistory, setManualHistory] = useState('');

  const [previousHistory, setPreviousHistory] = useState('');

  const [familyHistory, setFamilyHistory] = useState('');

  const [showReferralForm, setShowReferralForm] = useState(false);

  const [referralDeptSearch, setReferralDeptSearch] = useState('');

  const [referralTargetDept, setReferralTargetDept] = useState('');

  const [referralTargetDoctor, setReferralTargetDoctor] = useState('');

  const [referralReason, setReferralReason] = useState('');

  const [referralAdviceInputs, setReferralAdviceInputs] = useState({});

  // { [referralId]: text }
  const [symptomDurations, setSymptomDurations] = useState({});

  const [symptomsLineInHistory, setSymptomsLineInHistory] = useState('');

  const [openDurationFor, setOpenDurationFor] = useState(null);

  // Prescription State
  const [acceptedDiagnosis, setAcceptedDiagnosis] = useState([]);

  const [manualDiagnosis, setManualDiagnosis] = useState('');

  const [followUpAdvice, setFollowUpAdvice] = useState('');

  const [prescriptions, setPrescriptions] = useState([]);

  const [aiRxLoading, setAiRxLoading] = useState(false);

  const [aiRxError, setAiRxError] = useState('');

  const [nonPharmManagement, setNonPharmManagement] = useState([]);

  const [manualAdviceInput, setManualAdviceInput] = useState('');

  const [manualProcedureInput, setManualProcedureInput] = useState('');

  const [aiRouteOfCare, setAiRouteOfCare] = useState(null);

  // 'OPD' | 'IPD' | null
  const [routeOverride, setRouteOverride] = useState(null);

  const [showAdmissionRequestModal, setShowAdmissionRequestModal] = useState(false);

  const [admissionProcedureText, setAdmissionProcedureText] = useState('');

  const [admissionExpectedDays, setAdmissionExpectedDays] = useState('');

  const [planSubTab, setPlanSubTab] = useState('rx');

  // 'rx' | 'procedures' | 'nonpharm' | 'followup'

  // Manual Medicine Input State
  const [medName, setMedName] = useState('');

  const [medDosage, setMedDosage] = useState('1-0-1');

  const [medDuration, setMedDuration] = useState('3 Days');

    const rawActivePatient = patients.find((p) => p.id === selectedPatientId && doctorCanSee(p));
  const safeStr = (v) => (v && typeof v === 'object' ? (Object.keys(v).length === 0 ? '' : JSON.stringify(v)) : v || '');
  const activePatient = rawActivePatient
    ? {
        ...rawActivePatient,
        savedExamination: safeStr(rawActivePatient.savedExamination),
        dischargeConsent: safeStr(rawActivePatient.dischargeConsent),
        billing: safeStr(rawActivePatient.billing),
        labTriage: safeStr(rawActivePatient.labTriage),
        wardNotes: safeStr(rawActivePatient.wardNotes),
      }
    : null;


  useEffect(() => {
    if (activePatient?.savedSymptoms && activePatient.savedSymptoms.length > 0) {
      setSelectedSymptoms(activePatient.savedSymptoms);
      setSelectedNegativeHistory(activePatient.savedNegativeHistory || []);
      const restoredAnswers = {};
      (activePatient.savedNegativeHistory || []).forEach((item) => {
        restoredAnswers[item] = 'no';
      });
      setNegativeHistoryAnswers(restoredAnswers);
      setSelectedInvestigations(activePatient.savedInvestigations || []);
      setExamValues(activePatient.savedExamValues || {});
      setAiResult(activePatient.savedAiResult || null);
      setSelectedDdx(activePatient.savedSelectedDdx || []);
      setConsultStep('findings');
    } else {
      setSelectedSymptoms([]);
      setSelectedNegativeHistory([]);
      setNegativeHistoryAnswers({});
      setSelectedInvestigations([]);
      setExamValues({});
      setAiResult(null);
      setSelectedDdx([]);
      setConsultStep('history');
    }
    setAiExamError('');
    setManualHistory('');
    setSymptomsLineInHistory('');
    setPreviousHistory(activePatient?.savedPreviousHistory || '');
    setClinicalImages([]);
    setFamilyHistory(activePatient?.savedFamilyHistory || '');
    setExamSuggestions(null);
    setAiExamLoading(false);
    setManualDiagnosis('');
    setFollowUpAdvice('');
    setAiRouteOfCare(null);
    setRouteOverride(null);
    setManualAdviceInput('');
    setManualProcedureInput('');
    setPlanSubTab('rx');
    setShowReferralForm(false);
    setReferralTargetDept('');
    setReferralTargetDoctor('');
    setReferralReason('');
    setReferralDeptSearch('');
  }, [selectedPatientId]);

  // The Doctor's Desk opens on the patient queue: a consultation starts only when the doctor presses [ Rx ] on a patient.

  // --- Doctor Panel Actions ---

  const syncSymptomsIntoHistory = (newList, newDurations) => {
    const newLine = buildSymptomsLine(newList, newDurations);
    setManualHistory((prev) => {
      let rest = prev;
      if (symptomsLineInHistory && prev.startsWith(symptomsLineInHistory)) {
        rest = prev.slice(symptomsLineInHistory.length).replace(/^,\s*/, '');
      }
      return newLine ? (rest ? `${newLine}, ${rest}` : newLine) : rest;
    });
    setSymptomsLineInHistory(newLine);
  };

  const toggleSymptom = (symptom) => {
    const exists = selectedSymptoms.find((s) => s.id === symptom.id);
    const newList = exists ? selectedSymptoms.filter((s) => s.id !== symptom.id) : [...selectedSymptoms, symptom];
    setSelectedSymptoms(newList);
    if (!exists) setSymptomSearch('');
    syncSymptomsIntoHistory(newList, symptomDurations);
  };

  const DURATION_UNITS = ['Days', 'Weeks', 'Months', 'Years'];

  const setDuration = (symptomId, num, unit) => {
    const newDurations = { ...symptomDurations, [symptomId]: { num, unit } };
    setSymptomDurations(newDurations);
    syncSymptomsIntoHistory(selectedSymptoms, newDurations);
  };

  const runAIEngine = async () => {
    if (selectedSymptoms.length === 0 && !manualHistory) return;
    setAiLoading(true);
    setAiError('');
    setAiResult(null);

    const symNames = selectedSymptoms
      .map((s) => {
        const d = symptomDurations[s.id];
        return d && d.num ? `${s.name} (x ${d.num} ${d.unit})` : s.name;
      })
      .join(', ');

    const combinedClinicalImages = [...clinicalImages, ...(activePatient?.labImages || [])];
    const hasImages = combinedClinicalImages.length > 0;

    const promptText = `
      You are a multi-disciplinary panel of senior consultants working as a single expert AI — spanning General Medicine (Harrison's Principles of Internal Medicine), General Surgery (Bailey & Love's Short Practice of Surgery), Obstetrics & Gynecology (Williams Obstetrics, Dutta's Textbook of Obstetrics, Shaw's Textbook of Gynecology), Pediatrics (Nelson Textbook of Pediatrics), Orthopedics (Apley's), ENT, Dermatology, Ophthalmology, and Psychiatry. Identify which specialty the presentation actually belongs to from the symptoms and profile below, and reason at that specialty's full depth — an OBG case must be worked up with obstetric/gynecological rigor (gravida/para, gestational age where relevant, obstetric red flags), not generic internal-medicine reasoning, and the same principle applies for surgical, pediatric, or psychiatric presentations.
     
      Patient Profile: ${activePatient?.age}, ${activePatient?.gender}.
      Occupation: ${activePatient?.occupation}.
     Selected Clinical Findings & Symptoms: ${symNames}.
Doctor's Manual History: ${manualHistory || 'Not provided'}.
Previous History (Past Illness/Surgery/Medications): ${previousHistory || 'Not provided'}.
Family History: ${familyHistory || 'Not provided'}.
Negative History: ${selectedNegativeHistory.join(', ') || 'None confirmed'}.
Manual Examination Findings: ${examValues[MANUAL_EXAM_KEY] || 'Not documented'}.
Previous Visit Discharge Summary (if follow-up case): ${activePatient?.visitHistory?.length > 0 ? activePatient.visitHistory[activePatient.visitHistory.length - 1].dischargeSummary || 'Not available' : 'First visit / not applicable'}.
Referral/Consult Advice from other departments: ${
      (activePatient?.referrals || [])
        .filter((r) => r.advice)
        .map((r) => `${r.toDept}: ${r.advice}`)
        .join('; ') || 'None'
    }.
Investigations Ordered: ${selectedInvestigations.join(', ') || 'None selected'}.

General Examination Findings: ${
      (examSuggestions?.generalExamination || [])
        .map(
          (param) =>
            `${param.name}: ${examValues[param.name] && examValues[param.name].trim() ? examValues[param.name] : param.normalRange || 'Normal'}`
        )
        .join(', ') || 'Not documented'
    }.
Systemic Examination Findings: ${
      (examSuggestions?.systemicExamination || [])
        .map(
          (param) =>
            `${param.name}: ${examValues[param.name] && examValues[param.name].trim() ? examValues[param.name] : param.normalRange || 'Normal'}`
        )
        .join(', ') || 'Not documented'
    }. 
${activePatient?.labResults ? `Lab Investigation Results: ${activePatient.labResults}.` : ''}
      
Based on the complete patient summary above (symptoms, manual history, negative history, examination findings, and investigations), and standard modern medicine textbook provide a highly accurate Provisional Differential Diagnosis (top 3-4 conditions, ranked by likelihood) and suggest any additional standard laboratory/radiological investigations not already ordered.
      
      You MUST return your response as a valid JSON object matching exactly this schema (do not include markdown block ticks around it):
      {
        "ddx": ["Diagnosis 1", "Diagnosis 2", "Diagnosis 3"],
        "labs": ["Investigation 1", "Investigation 2", "Investigation 3"],
        "reasoning": "Short paragraph explaining the clinical reasoning behind the above differential diagnosis list."
      }
    `;

    // Jo images hoy to vision model vapro, ane content ne text+image array banavo

    let imageFindings = '';
    if (hasImages) {
      imageFindings = await extractImageFindings(combinedClinicalImages);
    }

    const finalPromptText = imageFindings
      ? `${promptText}\n\nRADIOLOGY/CLINICAL IMAGE FINDINGS (extracted by vision AI):\n${imageFindings}\n\nFactor these image findings into your differential diagnosis.`
      : promptText;

    const messageContent = finalPromptText;

    try {
      const response = await groqChat({
        model: 'openai/gpt-oss-120b',
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'user',
            content: messageContent,
          },
        ],
      });

      if (!response.ok) {
        try {
          // Attempt to parse the error as JSON
          const errorData = await response.json();
          console.error('Groq API Error:', errorData);
          setAiError(errorData.error?.message || `API request failed: ${response.status}`);
        } catch (parseError) {
          // Fallback if the server returns HTML/Text (e.g., 502 Bad Gateway)
          console.error(`Groq API Error (Non-JSON): ${response.status} ${response.statusText}`);
          setAiError(`Server error: ${response.status} ${response.statusText}`);
        }
        return;
      }

      const data = await response.json();
      const resultText = data.choices?.[0]?.message?.content;

      if (resultText) {
        const parsedResult = JSON.parse(resultText);
        setAiResult(parsedResult);
        setSelectedDdx(parsedResult.ddx || []);
        setConsultStep('diagnosis');
      } else {
        console.error('AI Engine returned an empty response');
      }
    } catch (error) {
      console.error('API Error:', error);
      setAiError('Failed to connect to AI Engine. Please try again.');
    } finally {
      setAiLoading(false);
    }
  };

  //

  const toggleDdxSelection = (diagnosis) => {
    if (selectedDdx.includes(diagnosis)) {
      setSelectedDdx(selectedDdx.filter((d) => d !== diagnosis));
    } else {
      setSelectedDdx([...selectedDdx, diagnosis]);
    }
  };

  const toggleAiLab = (lab) => {
    setSelectedAiLabs((prev) => (prev.includes(lab) ? prev.filter((l) => l !== lab) : [...prev, lab]));
  };

  const sendDiagnosisLabsToLab = () => {
    if (!activePatient || selectedAiLabs.length === 0) return;
    if (!labPriority) {
      showToast('Please select Routine or Urgent priority first.');
      return;
    }
    const mergedInvestigations = Array.from(new Set([...selectedInvestigations, ...selectedAiLabs]));
    const finalExamValues = buildFinalExamValues();
    recordLabOrders(activePatient, selectedAiLabs, labPriority);
    const patch = {
      status: 'Doctor',
      labStatus: 'Pending',
      labPriority,
      investigationsOrdered: mergedInvestigations,
      savedNegativeHistory: selectedNegativeHistory || [],
      savedInvestigations: mergedInvestigations,
      savedExamValues: finalExamValues,
      savedSymptoms: selectedSymptoms,
      savedManualHistory: manualHistory,
      savedAiResult: aiResult,
      savedSelectedDdx: selectedDdx,
    };

    setPatients(patients.map((p) => (p.id === activePatient.id ? { ...p, ...patch } : p)));
    updatePatientInDb(activePatient.dbId, {
      status: 'Doctor',
      lab_status: 'Pending',
      lab_priority: labPriority,
      investigations_ordered: mergedInvestigations,
      saved_negative_history: patch.savedNegativeHistory,
      saved_investigations: patch.savedInvestigations,
      saved_exam_values: patch.savedExamValues,
      saved_symptoms: patch.savedSymptoms,
      saved_manual_history: patch.savedManualHistory,
      saved_ai_result: patch.savedAiResult,
      saved_selected_ddx: patch.savedSelectedDdx,
    });
    // Patient ne DE-select nathi karvano — nahi to consult panel band thai jay ane
    // patient "gayab thai gayo" evu lage. Patient list ma j rehse (status: 'Doctor'),
    // ane doctor labs pending review kari continue kari sake che.
    setSelectedAiLabs([]);
    setLabPriority(null);
    showToast(`Sent for lab: ${selectedAiLabs.join(', ')}`);
  };

  const sendToLab = () => {
    if (!activePatient) return;
    if (!labPriority) {
      showToast('Please select Routine or Urgent priority first.');
      return;
    }
    const finalExamValues = buildFinalExamValues();
    recordLabOrders(activePatient, selectedInvestigations, labPriority);
    const patch = {
      status: 'Doctor',
      labStatus: 'Pending',
      labPriority,
      investigationsOrdered: selectedInvestigations || [],
      savedNegativeHistory: selectedNegativeHistory || [],
      savedInvestigations: selectedInvestigations || [],
      savedExamValues: finalExamValues,
      savedSymptoms: selectedSymptoms,
      savedManualHistory: manualHistory,
      savedAiResult: aiResult,
      savedSelectedDdx: selectedDdx,
    };
    setPatients(patients.map((p) => (p.id === activePatient.id ? { ...p, ...patch } : p)));
    updatePatientInDb(activePatient.dbId, {
      status: 'Doctor',
      lab_status: 'Pending',
      lab_priority: labPriority,
      investigations_ordered: patch.investigationsOrdered,
      saved_negative_history: patch.savedNegativeHistory,
      saved_investigations: patch.savedInvestigations,
      saved_exam_values: patch.savedExamValues,
      saved_symptoms: patch.savedSymptoms,
      saved_manual_history: patch.savedManualHistory,
      saved_ai_result: patch.savedAiResult,
      saved_selected_ddx: patch.savedSelectedDdx,
    });
    setLabPriority(null);
  };

  const acceptDiagnosis = () => {
    const manual = manualDiagnosis.trim();
    const finalDx = manual ? [...selectedDdx, manual] : selectedDdx;
    if (finalDx.length === 0) return;
    setAcceptedDiagnosis(finalDx);
    setNonPharmManagement([]);
    if (activePatient) {
      const finalExamValues = buildFinalExamValues();
      setPatients((prev) =>
        prev.map((p) =>
          p.id === activePatient.id
            ? {
                ...p,
                savedExamValues: finalExamValues,
                savedManualHistory: manualHistory,
                savedPreviousHistory: previousHistory,
                savedFamilyHistory: familyHistory,
                savedSymptoms: selectedSymptoms,
                savedNegativeHistory: selectedNegativeHistory,
              }
            : p
        )
      );
      updatePatientInDb(activePatient.dbId, {
        saved_exam_values: finalExamValues,
        saved_manual_history: manualHistory,
        saved_previous_history: previousHistory,
        saved_family_history: familyHistory,
        saved_symptoms: selectedSymptoms,
        saved_negative_history: selectedNegativeHistory,
      });
    }
    setConsultStep('plan');
  };

  const generateAIPrescription = async () => {
    if (acceptedDiagnosis.length === 0) return;
    setAiRxLoading(true);
    setAiRxError('');

    const diagnosisList = acceptedDiagnosis.join(', ');
    const promptText = `
      You are a multi-disciplinary panel of senior consultants writing a complete, evidence-based treatment plan as a single expert AI — spanning General Medicine (Harrison's Principles of Internal Medicine), General Surgery (Sabiston Textbook of Surgery), Obstetrics & Gynecology (Williams Obstetrics, Dutta's Textbook of Obstetrics, Shaw's Textbook of Gynecology, FOGSI guidelines), Pediatrics, Orthopedics, Ent, Opthalmoloy ,cradiology  and Psychiatry. Match the treatment plan's specialty depth to the diagnosis given — an obstetric or gynecological diagnosis must get an OBG-specialist-grade plan (correct drug safety category for pregnancy/lactation where relevant, standard OBG monitoring and referral thresholds), not a generic internal-medicine plan.
      
          Patient Profile: ${activePatient?.age}, ${activePatient?.gender}.
      Final Diagnosis: ${diagnosisList}.
      Vitals: ${activePatient?.vitals ? JSON.stringify(activePatient.vitals) : 'Not recorded'}.
      Triage: ${activePatient?.triage}.
      Previous History: ${previousHistory || 'Not provided'}.
      Family History: ${familyHistory || 'Not provided'}.

      IMPORTANT SAFETY INSTRUCTION: Do not default to oral medication out of caution. If the diagnosis, severity, vitals, or triage level (e.g., RED/unstable vitals, sepsis, severe dehydration, inability to tolerate oral intake, severe infection, obstetric emergency) clinically warrants IV/parenteral therapy or inpatient monitoring under standard guidelines, you MUST prescribe the appropriate IV medications/fluids and set "routeOfCare" to "IPD". Only use "OPD" when oral/outpatient management is genuinely sufficient per guidelines. Under-prescribing IV therapy when indicated is a critical error to avoid.

      Generate a complete management plan for this diagnosis, including:
          1. "medications" - standard pharmacological prescription with proper drug names, dosages, durations, and instructions. Prefix IV medications clearly, e.g. "Inj. Ceftriaxone 1g IV BD".
      2. "nonPharmacological" - ONLY passive lifestyle/monitoring guidance that does not require a clinician to physically DO anything to the patient: diet advice, rest, hydration, positioning, follow-up scheduling, patient education. Do NOT put any hands-on clinical action here.
      3. "proceduralManagement" - ANY hands-on clinical action a doctor/nurse must physically perform: incision & drainage, suturing, splinting/casting, dressing/wound care, catheterization, injections/infusions given as a procedure (not the drug itself), physiotherapy sessions, referral for surgery, delivery/OT procedures, etc. If an item involves touching, treating, or physically intervening on the patient, it belongs here — NOT in nonPharmacological. If none are indicated, return an empty array.
      4. "routeOfCare" - "IPD" if inpatient admission and IV therapy/monitoring is clinically indicated, otherwise "OPD".
      5. "routeReason" - one short sentence justifying the routeOfCare decision.

      You MUST return your response as a valid JSON object matching exactly this schema (no markdown formatting):
      {
        "medications": [
          {
            "name": "Full drug name and strength (e.g., Tab. Paracetamol 500mg or Inj. Ceftriaxone 1g IV BD)",
            "dosage": "e.g., 1-0-1 or STAT",
            "duration": "e.g., 3 Days",
            "note": "e.g., After meals"
          }
        ],
        "nonPharmacological": ["Advice 1", "Advice 2"],
        "proceduralManagement": ["Procedure 1", "Procedure 2"],
        "routeOfCare": "OPD",
        "routeReason": "..."
      }
    `;

    try {
      const response = await groqChat({
        model: 'openai/gpt-oss-120b',
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'user',
            content: promptText,
          },
        ],
      });

      const data = await response.json();
      const resultText = data.choices?.[0]?.message?.content;

      if (resultText) {
        const parsedResult = JSON.parse(resultText);
        const newMeds = (parsedResult.medications || []).map((m, index) => ({
          id: Date.now() + index,
          ...m,
        }));
        setPrescriptions(newMeds);
        setNonPharmManagement([
          ...(parsedResult.nonPharmacological || []).map((t) => ({ type: 'Advice', text: t })),
          ...(parsedResult.proceduralManagement || []).map((t) => ({ type: 'Procedure', text: t })),
        ]);
        setAiRouteOfCare(parsedResult.routeOfCare === 'IPD' ? 'IPD' : 'OPD');
        setRouteOverride(null);
      } else {
        setAiRxError('AI Engine returned an empty prescription.');
      }
    } catch (err) {
      console.error(err);
      setAiRxError('Failed to generate AI Prescription. Please try again.');
    } finally {
      setAiRxLoading(false);
    }
  };

  const addManualMedicine = () => {
    if (!medName.trim()) return;
    const newMed = {
      id: Date.now(),
      name: medName,
      dosage: medDosage,
      duration: medDuration,
      note: '',
    };
    setPrescriptions([...prescriptions, newMed]);
    setMedName('');
  };

  const removeMedicine = (id) => {
    setPrescriptions(prescriptions.filter((m) => m.id !== id));
  };

  const addManualAdvice = () => {
    const text = manualAdviceInput.trim();
    if (!text) return;
    setNonPharmManagement([...nonPharmManagement, { type: 'Advice', text }]);
    setManualAdviceInput('');
  };

  const addManualProcedure = () => {
    const text = manualProcedureInput.trim();
    if (!text) return;
    setNonPharmManagement([...nonPharmManagement, { type: 'Procedure', text }]);
    setManualProcedureInput('');
  };

  const removeNonPharmItem = (index) => {
    setNonPharmManagement(nonPharmManagement.filter((_, i) => i !== index));
  };

  const renderCourseBadge = (m) => {
    const pr = getMedProgress(m);
    if (!pr.total) return null;
    const left = pr.total - pr.dayNo + 1; // aaje sahit
    return (
      <span className="ml-2 text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-indigo-100 text-indigo-700">
        Day {pr.dayNo}/{pr.total} • {left <= 1 ? 'last day' : `${left} days left`}
      </span>
    );
  };

  const updateDischargeMed = (i, field, value) =>
    setDischargeMedsDraft((prev) => prev.map((x, j) => (j === i ? { ...x, [field]: value } : x)));

  const addDischargeExtraMed = () => {
    const name = dischargeExtraMed.name.trim();
    if (!name || !(parseInt(dischargeExtraMed.days) > 0)) {
      showToast('Medicine name ane days lakho.');
      return;
    }
    setDischargeMedsDraft((prev) => [
      ...prev,
      {
        key: `extra-${Date.now()}`,
        name,
        dosage: dischargeExtraMed.dosage || '1-0-1',
        daysLeft: String(parseInt(dischargeExtraMed.days)),
        selected: true,
        note: 'New (added at discharge)',
      },
    ]);
    setDischargeExtraMed({ name: '', dosage: '1-0-1', days: '' });
  };

  const getPickedDischargeMeds = () =>
    dischargeMedsDraft
      .filter((m) => m.selected && parseInt(m.daysLeft) > 0)
      .map((m) => ({ id: m.key, name: m.name, dosage: m.dosage, duration: `${parseInt(m.daysLeft)} Days` }));

  const getDeliveryDraft = (patientId) => {
    if (deliveryFormInputs[patientId]) return deliveryFormInputs[patientId];
    const pt = patients.find((x) => x.id === patientId);
    return {
      modeOfDelivery: '',
      dateTime: '',
      babySex: '',
      birthWeight: '',
      apgar1min: '',
      apgar5min: '',
      motherCondition: '',
      babyCondition: '',
      notes: '',
      ...(pt?.deliveryDetails || {}),
    };
  };

  const setDeliveryField = (patientId, field, value) => {
    setDeliveryFormInputs((prev) => ({
      ...prev,
      [patientId]: { ...getDeliveryDraft(patientId), [field]: value },
    }));
  };

  const setNoteType = (patient, type) => {
    const updated = { ...(patient.deliveryDetails || {}), noteType: type };
    setPatients((prev) => prev.map((p) => (p.id === patient.id ? { ...p, deliveryDetails: updated } : p)));
    updatePatientInDb(patient.dbId, { delivery_details: updated });
  };

  const saveDeliveryDetails = (patient) => {
    const merged = { ...(patient.deliveryDetails || {}), ...getDeliveryDraft(patient.id), noteType: 'delivery' };
    if (!merged.modeOfDelivery && !merged.dateTime) {
      showToast('Please fill at least Mode of Delivery and Date/Time before saving.');
      return;
    }

    setPatients((prev) => prev.map((p) => (p.id === patient.id ? { ...p, deliveryDetails: merged } : p)));
    updatePatientInDb(patient.dbId, { delivery_details: merged });
    showToast('Delivery / Birth details saved. The Birth Note will be added to the Discharge Summary automatically.');
  };

  const toggleIpdExpanded = (patientId) => {
    setIpdExpandedIds((prev) => ({ ...prev, [patientId]: !prev[patientId] }));
  };

  const addIpdDay = (patient) => {
    const days = patient.dailyOrders || [];
    const lastDay = days[days.length - 1];
    const carried = [];
    const finished = [];
    (lastDay?.meds || []).forEach((m) => {
      const pr = getMedProgress(m);
      if (pr.total && pr.dayNo >= pr.total) {
        finished.push(m.name);
        return;
      } // course puro
      carried.push({
        ...m,
        id: Date.now() + Math.random(),
        given: false,
        requested: false,
        courseId: m.courseId || m.id,
        dayNo: pr.dayNo + 1,
        totalDays: pr.total,
      });
    });
    const newDay = {
      id: `day-${Date.now()}`,
      label: `Day ${days.length + 1}`,
      date: new Date().toLocaleDateString('en-GB'),
      meds: carried,
      advice: (lastDay?.advice || []).map((a) => ({ ...a, id: Date.now() + Math.random() })),
      procedures: [],
      vitalsLog: [],
    };
    saveIpdDailyOrders(patient, [...days, newDay]);
    setIpdActiveDayMap((prev) => ({ ...prev, [patient.id]: newDay.id }));
    if (finished.length) showToast(`Course complete, ${newDay.label} ma carry nathi thaya: ${finished.join(', ')}`);
  };

  const removeIpdDay = (patient, dayId) => {
    if (!window.confirm('Delete this day and all its orders (meds, advice, procedures, vitals)? This cannot be undone.')) return;
    const updatedDays = (patient.dailyOrders || []).filter((d) => d.id !== dayId);
    const reqs = (patient.ipdDrugRequests || []).filter((r) => !(r.auto && r.dayId === dayId && r.status === 'Pending'));
    saveIpdDailyOrders(patient, updatedDays, reqs);
    setIpdActiveDayMap((prev) => {
      const next = { ...prev };
      if (next[patient.id] === dayId) delete next[patient.id];
      return next;
    });
  };

  const updateIpdDayDate = (patient, dayId, newDate) => {
    const updatedDays = (patient.dailyOrders || []).map((d) => (d.id === dayId ? { ...d, date: newDate } : d));
    saveIpdDailyOrders(patient, updatedDays);
  };

  const handleIpdMedInputChange = (patientId, field, value) => {
    setIpdMedInputs((prev) => ({
      ...prev,
      [patientId]: {
        ...(prev[patientId] || { name: '', dosage: '1-0-1', duration: '' }),
        [field]: value,
      },
    }));
  };

  const addIpdMedication = (patient) => {
    const activeDay = getActiveIpdDay(patient);
    if (!activeDay) return; // no day selected/created yet
    const input = ipdMedInputs[patient.id];
    if (!input || !input.name || !input.name.trim()) return;
    const newMed = {
      id: Date.now(),
      name: input.name.trim(),
      dosage: input.dosage || '1-0-1',
      duration: input.duration || '',
      courseId: Date.now(),
      dayNo: 1,
      totalDays: parseDurationDays(input.duration),
      note: '',
      given: false,
    };
    const updatedDays = (patient.dailyOrders || []).map((d) => (d.id === activeDay.id ? { ...d, meds: [...d.meds, newMed] } : d));
    saveIpdDailyOrders(patient, updatedDays);
    setIpdMedInputs((prev) => ({ ...prev, [patient.id]: { name: '', dosage: '1-0-1', duration: '' } }));
  };

  const removeIpdMedication = (patient, dayId, medId) => {
    const updatedDays = (patient.dailyOrders || []).map((d) => (d.id === dayId ? { ...d, meds: d.meds.filter((m) => m.id !== medId) } : d));
    const reqs = (patient.ipdDrugRequests || []).filter((r) => !(r.auto && r.medId === medId && r.status === 'Pending'));
    saveIpdDailyOrders(patient, updatedDays, reqs);
  };

  const addIpdAdvice = (patient) => {
    const activeDay = getActiveIpdDay(patient);
    const text = (ipdAdviceInputs[patient.id] || '').trim();
    if (!activeDay || !text) return;
    const newAdvice = { id: Date.now(), text };
    const updatedDays = (patient.dailyOrders || []).map((d) => (d.id === activeDay.id ? { ...d, advice: [...d.advice, newAdvice] } : d));
    saveIpdDailyOrders(patient, updatedDays);
    setIpdAdviceInputs((prev) => ({ ...prev, [patient.id]: '' }));
  };

  const removeIpdAdvice = (patient, dayId, adviceId) => {
    const updatedDays = (patient.dailyOrders || []).map((d) =>
      d.id === dayId ? { ...d, advice: d.advice.filter((a) => a.id !== adviceId) } : d
    );
    saveIpdDailyOrders(patient, updatedDays);
  };

  const addIpdProcedure = (patient) => {
    const activeDay = getActiveIpdDay(patient);
    const text = (ipdProcedureInputs[patient.id] || '').trim();
    if (!activeDay || !text) return;
    const newProcedure = { id: Date.now(), text };
    const updatedDays = (patient.dailyOrders || []).map((d) =>
      d.id === activeDay.id ? { ...d, procedures: [...(d.procedures || []), newProcedure] } : d
    );
    saveIpdDailyOrders(patient, updatedDays);
    setIpdProcedureInputs((prev) => ({ ...prev, [patient.id]: '' }));
  };

  const removeIpdProcedure = (patient, dayId, procedureId) => {
    const updatedDays = (patient.dailyOrders || []).map((d) =>
      d.id === dayId ? { ...d, procedures: (d.procedures || []).filter((pr) => pr.id !== procedureId) } : d
    );
    saveIpdDailyOrders(patient, updatedDays);
  };

  const setIpdProcedureOutcome = (patient, dayId, procedureId, field, value) => {
    const updatedDays = (patient.dailyOrders || []).map((d) =>
      d.id === dayId ? { ...d, procedures: (d.procedures || []).map((pr) => (pr.id === procedureId ? { ...pr, [field]: value } : pr)) } : d
    );
    saveIpdDailyOrders(patient, updatedDays);
  };

  const openDischargeModal = (patient) => {
    setDischargePatient(patient);
    setDischargeStep(1);
    setDischargeOutcome('');
    setConsentGiverName('');
    setConsentRelation('');
    setConsentMobile('');
    setConsentReason('');
    setReferredHospital('');
    manualSummaryRef.current = false;
    setDischargeSummary('');
    setDischargeSummaryError('');
    setShowDischargeModal(true);
  };

  // Doctor can skip / replace the AI and write the summary by hand (template pre-filled with the sections).
  const startManualDischargeSummary = (force = false) => {
    manualSummaryRef.current = true;
    setDischargeSummaryLoading(false);
    setDischargeSummaryError('');
    setDischargeSummary((prev) =>
      !force && prev && prev.trim()
        ? prev
        : `Chief Complaint & Presenting History:\n\n\nExamination & Investigation Findings:\n\n\nFinal Diagnosis: ${(dischargePatient?.diagnoses || []).join(', ')}\n\n\nHospital Course:\n\n\nCondition at Discharge:\n\n\nAdvice & Follow-up:\n\n\nRed Flag Warning Signs:\n`
    );
  };

  const generateDischargeSummary = async () => {
    if (!dischargePatient) return;
    manualSummaryRef.current = false;
    setDischargeSummaryLoading(true);
    setDischargeSummaryError('');

    const admissionStr = dischargePatient.admittedAt ? new Date(dischargePatient.admittedAt).toLocaleString('en-IN') : 'Not recorded';
    const dischargeStr = new Date().toLocaleString('en-IN');

    const latestVitals = getLatestVitals(dischargePatient);
    const vitalsStr = latestVitals
      ? `BP ${latestVitals.bp}, Pulse ${latestVitals.pulse}, Temp ${latestVitals.temp}, SpO2 ${latestVitals.spo2}${latestVitals.time ? ` (recorded at ${latestVitals.time})` : ''}`
      : 'Not recorded';

    const admissionVitalsStr = dischargePatient.vitals
      ? `BP ${dischargePatient.vitals.bp}, Pulse ${dischargePatient.vitals.pulse}, Temp ${dischargePatient.vitals.temp}, SpO2 ${dischargePatient.vitals.spo2}`
      : 'Not recorded';

    const daysSummary = (dischargePatient.dailyOrders || [])
      .map((day) => {
        const medsStr = (day.meds || []).map((m) => `${m.name} (${m.dosage}, ${m.duration})`).join('; ') || 'None';
        const adviceStr = (day.advice || []).map((a) => a.text).join('; ') || 'None';
        const procStr =
          (day.procedures || [])
            .map(
              (pr) =>
                `${pr.text}${pr.outcome ? ` [Outcome: ${pr.outcome}${pr.outcomeNotes ? ' — ' + pr.outcomeNotes : ''}]` : ' [Outcome: not recorded]'}`
            )
            .join('; ') || 'None';
        const vitalsLogStr =
          (day.vitalsLog || []).map((v) => `${v.time}: BP ${v.bp}, Pulse ${v.pulse}, Temp ${v.temp}, SpO2 ${v.spo2}`).join(' | ') ||
          'Not recorded';
        return `${day.label}${day.date ? ` (${day.date})` : ''}: Vitals[${vitalsLogStr}]; Medications[${medsStr}]; Advice[${adviceStr}]; Procedures[${procStr}]`;
      })
      .join('\n');

    const consentStr = ['LAMA', 'DAMA', 'Referred', 'Death / Expired'].includes(dischargeOutcome)
      ? `Consent Given By: ${consentGiverName || 'Not recorded'}, Relation: ${consentRelation || 'Not recorded'}, Mobile: ${consentMobile || 'Not recorded'}, Reason: ${consentReason || 'Not recorded'}`
      : 'N/A';

    const noteType = getNoteType(dischargePatient);
    if (noteType === 'delivery' && !dischargePatient.deliveryDetails?.modeOfDelivery) {
      setDischargeSummaryError(
        'Delivery & Newborn Note is selected, but delivery details are not saved. Please save the Delivery / Birth details first, or change the note type to "No special note".'
      );
      setDischargeSummaryLoading(false);
      return;
    }

    const promptText = `
You are a senior consultant preparing a formal Discharge Summary as per NABH/JCI documentation standards, using the same clinical reasoning depth as the diagnosis and treatment plan already generated for this patient.

Patient: ${dischargePatient.name}, ${dischargePatient.age}, ${dischargePatient.gender}, UHID: ${dischargePatient.uhid}.
Chief Complaint at Admission: ${dischargePatient.complaint || 'Not recorded'}.
Presenting Symptoms: ${(dischargePatient.savedSymptoms || []).map((s) => s.name).join(', ') || 'Not recorded'}.
Doctor's Manual History (Chief Complaint/HPI): ${dischargePatient.savedManualHistory || 'Not recorded'}.
Negative History: ${(dischargePatient.savedNegativeHistory || []).join(', ') || 'None confirmed'}.
Family History: ${dischargePatient.savedFamilyHistory || 'Not recorded'}.
Negative History: ${(dischargePatient.savedNegativeHistory || []).join(', ') || 'None confirmed'}.
Examination Findings on Admission: ${
      dischargePatient.savedExamValues
        ? Object.entries(dischargePatient.savedExamValues)
            .map(([k, v]) => `${k}: ${v}`)
            .join(', ')
        : 'Not documented'
    }.
Investigations Ordered: ${(dischargePatient.savedInvestigations || []).join(', ') || 'None'}.
Lab Results: ${dischargePatient.labResults || 'Not recorded'}.
Admission Date & Time: ${admissionStr}.
Discharge Date & Time: ${dischargeStr}.
Admission Vitals: ${admissionVitalsStr}.
Latest/Discharge Vitals: ${vitalsStr}.
Final Diagnosis: ${(dischargePatient.diagnoses || []).join(', ') || 'Not recorded'}.
Medication Administration Status: ${(() => {
      const s = getMedGivenStats(dischargePatient);
      return `${s.given} of ${s.total} doses marked as given, ${s.pending} pending at time of discharge.`;
    })()}
Day-wise Hospital Course:
${daysSummary || 'Not recorded'}
Discharge Outcome: ${dischargeOutcome}.
${consentStr}
${
  noteType === 'delivery' && dischargePatient.deliveryDetails
    ? `
Delivery / Birth Details (structured, doctor-entered — use these exact values for the Delivery Note & Outcome section):
Mode of Delivery: ${dischargePatient.deliveryDetails.modeOfDelivery || 'Not recorded'}
Date & Time of Delivery: ${dischargePatient.deliveryDetails.dateTime || 'Not recorded'}
Baby Sex: ${dischargePatient.deliveryDetails.babySex || 'Not recorded'}
Birth Weight: ${dischargePatient.deliveryDetails.birthWeight || 'Not recorded'} kg
Apgar Score: ${dischargePatient.deliveryDetails.apgar1min || 'NR'} (1 min), ${dischargePatient.deliveryDetails.apgar5min || 'NR'} (5 min)
Condition of Mother: ${dischargePatient.deliveryDetails.motherCondition || 'Not recorded'}
Condition of Baby: ${dischargePatient.deliveryDetails.babyCondition || 'Not recorded'}
Additional Notes: ${dischargePatient.deliveryDetails.notes || 'None'}
`
    : ''
}

Generate a complete, professional Discharge Summary including:
1. Chief Complaint & Presenting History (use the chief complaint, symptoms, and manual history given above)
2. Examination & Investigation Findings (brief summary of what was found on admission)
3. Final Diagnosis/Provisional Diagnosis
4. Brief Hospital Course (chronological narrative referencing the day-wise data — explicitly mention whether each procedure performed was successful or had a complication, based on the recorded outcome)
${
  noteType === 'delivery'
    ? '5. "Delivery Note & Outcome": mode of delivery, date/time, baby sex, birth weight, Apgar scores, condition of mother and baby, using EXACTLY the structured Delivery / Birth Details given below. Do not invent values.'
    : noteType === 'procedure'
      ? '5. "Procedure Summary": surgeries/procedures performed, findings and course, based on the recorded day-wise procedures and their outcomes.'
      : '5. Do NOT include any Delivery Note, Newborn Note or Procedure Summary section for this patient.'
}
6. Discharge Medications: do NOT list any drug names, doses or durations (the take-home medication table is printed separately). Write only one line: "Discharge medications: as per the table below."
7. Condition at Discharge (based on latest vitals and outcome)
8. Advice & Follow-up Instructions (in both English or Gujarati, clear and patient-friendly)
9. Red Flag Warning Signs (when to return to hospital immediately)

CRITICAL FORMATTING RULES:
- Do NOT restate the patient's name, UHID, age, gender, admission date/time, or discharge date/time anywhere in your output — these already appear in a separate header in the printed document, so repeating them creates duplication.
- Do NOT include a separate itemized medication table with dosages and durations — the full medication table is printed separately as a dedicated table in the document. You may mention medication names briefly in the Hospital Course narrative only if clinically relevant (e.g. "started on IV antibiotics"), but do not list dosage/duration for each drug.
- Start your response directly with the "Chief Complaint & Presenting History" section heading — no greeting, no patient info block at the top.

Keep the tone formal, clinical, and concise. Return ONLY the discharge summary as plain readable text (not JSON, no markdown fences), formatted with clear section headings.
`;

    try {
      const response = await groqChat({
        model: 'openai/gpt-oss-120b',
        messages: [
          {
            role: 'system',
            content: 'You are an expert clinical documentation assistant. Return only plain text, no JSON, no markdown code fences.',
          },
          { role: 'user', content: promptText },
        ],
      });

      if (!response.ok) {
        if (!manualSummaryRef.current) setDischargeSummaryError(`Server error: ${response.status} ${response.statusText}`);
        setDischargeSummaryLoading(false);
        return;
      }

      const data = await response.json();
      const resultText = data.choices?.[0]?.message?.content;
      if (resultText) {
        if (!manualSummaryRef.current) setDischargeSummary(resultText.trim());
      } else if (!manualSummaryRef.current) {
        setDischargeSummaryError('AI Engine returned an empty discharge summary.');
      }
    } catch (error) {
      console.error('Discharge Summary AI Error:', error);
      if (!manualSummaryRef.current) setDischargeSummaryError('Failed to generate discharge summary. Please try again.');
    } finally {
      setDischargeSummaryLoading(false);
    }
  };

  const confirmDischargeAndSendToPharmacy = () => {
    if (!dischargePatient) return;
    const ticked = dischargeMedsDraft.filter((m) => m.selected);
    if (ticked.some((m) => !(parseInt(m.daysLeft) > 0))) {
      showToast('Tick karela darek medicine mate "Days to give" lakho.');
      return;
    }
    const dischargeMeds = getPickedDischargeMeds();
    const dischargedAt = new Date().toISOString();
    const consent = ['LAMA', 'DAMA', 'Referred', 'Death / Expired'].includes(dischargeOutcome)
      ? { name: consentGiverName, relation: consentRelation, mobile: consentMobile, reason: consentReason }
      : {};

    setPatients((prev) =>
      prev.map((pt) =>
        pt.id === dischargePatient.id
          ? {
              ...pt,
              status: 'Pharmacy',
              dischargedAt,
              dischargeOutcome,
              dischargeConsent: consent,
              dischargeSummary,
              dischargeMeds,
              referredToHospital: dischargeOutcome === 'Referred' ? referredHospital : '',
              referralReason: dischargeOutcome === 'Referred' ? consentReason : '',
            }
          : pt
      )
    );

    updatePatientInDb(dischargePatient.dbId, {
      status: 'Pharmacy',
      discharged_at: dischargedAt,
      discharge_outcome: dischargeOutcome,
      discharge_consent: consent,
      discharge_summary: dischargeSummary,
      discharge_meds: dischargeMeds,
      referred_to_hospital: dischargeOutcome === 'Referred' ? referredHospital : null,
      referral_reason: dischargeOutcome === 'Referred' ? consentReason : null,
    });

    setShowDischargeModal(false);
    setDischargePatient(null);
  };

  const sharePrescription = (patient) => {
    const medsStr = (patient.prescriptions || []).map((m) => `${m.name} (${m.dosage}, ${m.duration})`).join('; ') || 'None';
    const text = `Prescription for ${patient.name} (${patient.uhid})\n\nDiagnosis: ${(patient.diagnoses || []).join(', ') || 'N/A'}\nMedicines: ${medsStr}\nAdvice: ${patient.followUpAdvice || '-'}\n\n- ${hospitalInfo.name}`;
    if (patient.whatsappOptIn && patient.contact) {
      window.open(buildWhatsappLink(patient.contact, text), '_blank');
    } else if (patient.email) {
      window.location.href = `mailto:${patient.email}?subject=${encodeURIComponent('Prescription - ' + patient.name)}&body=${encodeURIComponent(text)}`;
    } else if (patient.contact) {
      window.location.href = `sms:${patient.contact}?&body=${encodeURIComponent(text)}`;
    } else {
      showToast('No contact number or email available for this patient.');
    }
  };

  const addIpdInvestigation = (patient) => {
    const text = (ipdInvestigationInputs[patient.id] || '').trim();
    if (!text) return;
    const current = patient.investigationsOrdered || [];
    if (current.includes(text)) return;
    const priority = ipdLabPriority[patient.id];
    if (!priority) {
      showToast('Please select Routine or Urgent priority first.');
      return;
    }
    recordLabOrders(patient, [text], priority);
    const updated = [...current, text];
    const cat = getTestCategory(text);
    const isRadiology = cat === 'Radiology';

    const localPatch = {
      investigationsOrdered: updated,
      labStatus: 'Pending',
      labPriority: priority,
      ...(isRadiology ? { radiologyDone: false } : { diagLabDone: false }),
    };
    const dbPatch = {
      investigations_ordered: updated,
      lab_status: 'Pending',
      lab_priority: priority,
      ...(isRadiology ? { radiology_done: false } : { diag_lab_done: false }),
    };

    setPatients((prev) => prev.map((p) => (p.id === patient.id ? { ...p, ...localPatch } : p)));
    updatePatientInDb(patient.dbId, dbPatch);
    setIpdInvestigationInputs((prev) => ({ ...prev, [patient.id]: '' }));
    setIpdLabPriority((prev) => ({ ...prev, [patient.id]: null }));
  };

  const removeIpdInvestigation = (patient, item) => {
    const updated = (patient.investigationsOrdered || []).filter((i) => i !== item);
    setPatients((prev) => prev.map((p) => (p.id === patient.id ? { ...p, investigationsOrdered: updated } : p)));
    updatePatientInDb(patient.dbId, { investigations_ordered: updated });
  };

  const addReferral = (patient) => {
    if (!referralTargetDept.trim() || !referralReason.trim()) return;
    const newReferral = {
      id: Date.now() + Math.random(),
      toDept: referralTargetDept,
      toDoctor: referralTargetDoctor || '',
      reason: referralReason.trim(),
      requestedAt: new Date().toLocaleString('en-IN'),
      status: 'Pending',
      advice: '',
      fromDept: patient.department || '',
      fromDoctor: patient.ipdDoctorName || patient.assignedDoctor || '',
    };
    const updated = [...(patient.referrals || []), newReferral];
    setPatients((prev) => prev.map((p) => (p.id === patient.id ? { ...p, referrals: updated } : p)));
    updatePatientInDb(patient.dbId, { referrals: updated });
    setShowReferralForm(false);
    setReferralTargetDept('');
    setReferralTargetDoctor('');
    setReferralReason('');
    setReferralDeptSearch('');
  };

  const sendReferralAdvice = (patient, referralId) => {
    const text = (referralAdviceInputs[referralId] || '').trim();
    if (!text) return;
    const updated = (patient.referrals || []).map((r) =>
      r.id === referralId ? { ...r, advice: text, status: 'Answered', respondedAt: new Date().toLocaleString('en-IN') } : r
    );
    setPatients((prev) => prev.map((p) => (p.id === patient.id ? { ...p, referrals: updated } : p)));
    updatePatientInDb(patient.dbId, { referrals: updated });
    setReferralAdviceInputs((prev) => ({ ...prev, [referralId]: '' }));
  };

  const recommendReferralTransfer = (patient, referralId) => {
    const text = (referralAdviceInputs[referralId] || '').trim();
    const updated = (patient.referrals || []).map((r) =>
      r.id === referralId
        ? { ...r, advice: text || r.advice, status: 'Transfer Recommended', respondedAt: new Date().toLocaleString('en-IN') }
        : r
    );
    setPatients((prev) => prev.map((p) => (p.id === patient.id ? { ...p, referrals: updated } : p)));
    updatePatientInDb(patient.dbId, { referrals: updated });
    setReferralAdviceInputs((prev) => ({ ...prev, [referralId]: '' }));
  };

  const acceptReferralTransfer = (patient, referralId) => {
    const referral = (patient.referrals || []).find((r) => r.id === referralId);
    if (!referral) return;
    const newDoctor = referral.toDoctor || loggedDoctor || resolveDutyDoctor(referral.toDept, patient.visitType || 'OPD').doctorName || '';
    const typedAdvice = (referralAdviceInputs[referralId] || '').trim();
    const updatedReferrals = (patient.referrals || []).map((r) =>
      r.id === referralId
        ? { ...r, status: 'Transferred', advice: typedAdvice || r.advice, toDoctor: r.toDoctor || newDoctor, transferredAt: new Date().toLocaleString('en-IN') }
        : r
    );
    setReferralAdviceInputs((prev) => ({ ...prev, [referralId]: '' }));
    const isIpd = patient.status === 'IPD';
    const localPatch = {
      department: referral.toDept,
      assignedDoctor: newDoctor,
      referrals: updatedReferrals,
      ...(isIpd ? { ipdDoctorName: newDoctor, ipdDepartment: referral.toDept } : {}),
    };
    const dbPatch = {
      department: referral.toDept,
      assigned_doctor: newDoctor,
      referrals: updatedReferrals,
      ...(isIpd ? { ipd_doctor_name: newDoctor, ipd_department: referral.toDept } : {}),
    };
    setPatients((prev) => prev.map((p) => (p.id === patient.id ? { ...p, ...localPatch } : p)));
    updatePatientInDb(patient.dbId, dbPatch);
  };

  const dismissReferralTransfer = (patient, referralId) => {
    const updated = (patient.referrals || []).map((r) => (r.id === referralId ? { ...r, status: 'Answered' } : r));
    setPatients((prev) => prev.map((p) => (p.id === patient.id ? { ...p, referrals: updated } : p)));
    updatePatientInDb(patient.dbId, { referrals: updated });
  };

  const finishConsultation = () => {
    if (!activePatient) return;
    const ivIndicated =
      aiRouteOfCare === 'IPD' ||
      requiresIVAdmission(
        prescriptions,
        nonPharmManagement.filter((i) => i.type === 'Procedure')
      );
    const finalRoute = routeOverride ? routeOverride : ivIndicated ? 'IPD' : 'OPD';

    if (finalRoute === 'IPD') {
      setAdmissionProcedureText('');
      setAdmissionExpectedDays('');
      setAdmissionSelectedDept(activePatient.department || '');
      setAdmissionSelectedDoctor(getDeptInfo(activePatient.department).doctorName || '');
      setShowAdmissionRequestModal(true);
      return;
    }

    completeConsultation('OPD', '');
  };

  const completeConsultation = (finalRoute, chosenWard) => {
    if (!activePatient) return;
    const nextStatus = finalRoute === 'IPD' ? 'IPD' : finalRoute === 'Admission' ? 'Admission' : 'Pharmacy';
    const hasPendingLab = (activePatient.investigationsOrdered || []).some((inv) => !(activePatient.completedTests || []).includes(inv));
    const labStatusPatch = hasPendingLab ? 'Pending' : activePatient.labStatus;

    let dailyOrdersPatch = activePatient.dailyOrders || [];
    const admittedAtPatch = nextStatus === 'IPD' && !activePatient.admittedAt ? new Date().toISOString() : activePatient.admittedAt;
    if (
      (nextStatus === 'IPD' || nextStatus === 'Admission') &&
      dailyOrdersPatch.length === 0 &&
      (prescriptions.length > 0 || nonPharmManagement.length > 0 || followUpAdvice.trim())
    ) {
      const day1Meds = prescriptions.map((m) => ({
        courseId: m.id || Date.now() + Math.random(),
        dayNo: 1,
        totalDays: parseDurationDays(m.duration),
        id: m.id || Date.now() + Math.random(),
        name: m.name,
        dosage: m.dosage,
        duration: m.duration,
        note: m.note || '',
      }));
      const day1Advice = [
        ...nonPharmManagement
          .filter((item) => item.type === 'Advice')
          .map((item) => ({
            id: Date.now() + Math.random(),
            text: item.text,
          })),
        ...(followUpAdvice.trim() ? [{ id: Date.now() + Math.random(), text: followUpAdvice.trim() }] : []),
      ];
      const day1Procedures = nonPharmManagement
        .filter((item) => item.type === 'Procedure')
        .map((item) => ({
          id: Date.now() + Math.random(),
          text: item.text,
        }));
      dailyOrdersPatch = [
        {
          id: `day-${Date.now()}`,
          label: 'Day 1',
          date: new Date().toLocaleDateString('en-GB'),
          meds: day1Meds,
          advice: day1Advice,
          procedures: day1Procedures,
          vitalsLog: [],
        },
      ];
    }

    const wardPatch = nextStatus === 'IPD' ? chosenWard : activePatient.ward;

    setPatients(
      patients.map((p) => {
        if (p.id === activePatient.id) {
          return {
            ...p,
            status: nextStatus,
            diagnoses: acceptedDiagnosis,
            prescriptions: prescriptions,
            nonPharmManagement: nonPharmManagement,
            followUpAdvice: followUpAdvice,
            labStatus: labStatusPatch,
            dailyOrders: dailyOrdersPatch,
            admittedAt: admittedAtPatch,
            ward: wardPatch,
            admissionProcedure: nextStatus === 'Admission' ? admissionProcedureText : p.admissionProcedure,
            admissionExpectedDays: nextStatus === 'Admission' ? admissionExpectedDays : p.admissionExpectedDays,
            department: nextStatus === 'Admission' ? admissionSelectedDept || p.department : p.department,
            ipdDoctorName: nextStatus === 'Admission' ? admissionSelectedDoctor : p.ipdDoctorName,
            ipdDepartment: nextStatus === 'Admission' ? admissionSelectedDept : p.ipdDepartment,
          };
        }
        return p;
      })
    );
    updatePatientInDb(activePatient.dbId, {
      status: nextStatus,
      diagnoses: acceptedDiagnosis,
      prescriptions: prescriptions,
      daily_orders: dailyOrdersPatch,
      non_pharm_management: nonPharmManagement,
      follow_up_advice: followUpAdvice,
      lab_status: labStatusPatch,
      admitted_at: admittedAtPatch,
      ward: wardPatch,
      ...(nextStatus === 'Admission'
        ? {
            admission_procedure: admissionProcedureText,
            admission_expected_days: admissionExpectedDays,
            department: admissionSelectedDept || activePatient.department,
            ipd_doctor_name: admissionSelectedDoctor,
            ipd_department: admissionSelectedDept,
          }
        : {}),
    });

    if (finalRoute === 'OPD') {
      const docInfo = getPatientDoctor(activePatient);
      bridgeFetch('/abha/fhir-bundle', {
        method: 'POST',
        facilityId: currentRole.hospitalId,
        body: {
          patientId: activePatient.dbId,
          patient: {
            name: activePatient.name,
            gender: activePatient.gender,
            uhid: activePatient.uhid,
            abhaNumber: activePatient.abhaNumber,
            abhaAddress: activePatient.abhaAddress,
            contact: activePatient.contact,
            address: activePatient.address,
          },
          encounter: { start: new Date().toISOString(), visitType: activePatient.visitType },
          practitioner: { name: docInfo.name, regNo: docInfo.regNo },
          vitals: activePatient.vitals,
          diagnoses: acceptedDiagnosis,
          prescriptions,
          labReports: [{ name: 'Lab results', resultText: activePatient.labResults }],
        },
      }).catch((e) => console.error('FHIR bundle failed:', e));
    }

        setSelectedPatientId(null);
    setActiveTab(nextStatus === 'IPD' ? 'ipd' : 'doctor');
    if (nextStatus === 'Pharmacy') {
      showToast(`${activePatient.name} → send to pharmacy done.`);
    }


    setPrescriptions([]);
    setNonPharmManagement([]);
    setFollowUpAdvice('');
    setAcceptedDiagnosis([]);
    setRouteOverride(null);
    setShowWardModal(false);
    setSelectedWardForAdmission('');
    setShowAdmissionRequestModal(false);
    setAdmissionProcedureText('');
    setAdmissionExpectedDays('');
    setAdmissionSelectedDept('');
    setAdmissionSelectedDoctor('');
  };

  // ===== UNIFIED OPD PRESCRIPTION (print + PDF share ek j source) =====

  // Patient treated dr and their signature

  // Plan screen par aekdum live data (DB ma save thaya pehla) sathe patient object
  const getLivePlanPatient = () => ({
    ...activePatient,
    diagnoses: acceptedDiagnosis,
    prescriptions,
    nonPharmManagement,
    followUpAdvice,
    savedManualHistory: manualHistory || activePatient?.savedManualHistory || '',
    savedPreviousHistory: previousHistory,
    savedFamilyHistory: familyHistory,
    savedNegativeHistory: selectedNegativeHistory,
    savedExamValues: buildFinalExamValues(),
    savedSymptoms: selectedSymptoms,
    investigationsOrdered: selectedInvestigations.length ? selectedInvestigations : activePatient?.investigationsOrdered || [],
  });

  // ================= NEW BLOCK START =================
  const MANUAL_EXAM_KEY = 'Examination (General & Systemic)';

  const [manualNegInput, setManualNegInput] = useState('');

  // { [patientId]: { type:'amt'|'pct', value:'' } }

  // ---------- FIX: blank print (recursion hatavyu) ----------
  // ---------- Manual (AI vagar) negative history / diagnosis ----------
  const addManualNegHistory = () => {
    const v = manualNegInput.trim();
    if (!v) return;
    setSelectedNegativeHistory((prev) => (prev.includes(v) ? prev : [...prev, v]));
    setManualNegInput('');
  };

  const renderManualDiagnosisBox = () => (
    <div className="w-full max-w-xl bg-white p-4 rounded-xl border shadow-sm space-y-3 text-left text-gray-700">
      <label className="text-xs font-bold text-gray-500 uppercase tracking-wider block">
        Manual Diagnosis (Without AI) — Voice / Keyboard
      </label>
      <VoiceField
        as="input"
        type="text"
        value={manualDiagnosis}
        onChange={(e) => setManualDiagnosis(e.target.value)}
        placeholder="Diagnosis lakho athva mic thi bolo..."
        className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
      />
      <div className="flex justify-end">
        <button
          onClick={acceptDiagnosis}
          disabled={!manualDiagnosis.trim() && selectedDdx.length === 0}
          className="bg-indigo-600 text-white px-5 py-2 rounded-lg text-sm font-bold disabled:opacity-40 flex items-center gap-2"
        >
          Accept & Continue to Plan <ArrowRight size={16} />
        </button>
      </div>
    </div>
  );

  const value = {
    labPriority,
    setLabPriority,
    ipdLabPriority,
    setIpdLabPriority,
    referredHospital,
    setReferredHospital,
    startManualDischargeSummary,
    DURATION_UNITS,
    IV_KEYWORDS,
    MANUAL_EXAM_KEY,
    NEG_PREFIX_RE,
    acceptDiagnosis,
    acceptReferralTransfer,
    acceptedDiagnosis,
    activePatient,
    addDischargeExtraMed,
    addIpdAdvice,
    addIpdDay,
    addIpdInvestigation,
    addIpdMedication,
    addIpdProcedure,
    addManualAdvice,
    addManualInvestigation,
    addManualMedicine,
    addManualNegHistory,
    addManualProcedure,
    addPreviousHistoryItem,
    addReferral,
    admissionExpectedDays,
    admissionProcedureText,
    aiError,
    aiExamError,
    aiExamLoading,
    aiLoading,
    aiResult,
    aiRouteOfCare,
    aiRxError,
    aiRxLoading,
    analyzeClinicalImage,
    baseHistoryName,
    buildFinalExamValues,
    clinicalImages,
    completeConsultation,
    confirmDischargeAndSendToPharmacy,
    consentGiverName,
    consentMobile,
    consentReason,
    consentRelation,
    consultStep,
    deliveryFormInputs,
    dischargeExtraMed,
    dischargeMedsDraft,
    dischargeOutcome,
    dischargePatient,
    dischargeStep,
    dischargeSummary,
    dischargeSummaryError,
    dischargeSummaryLoading,
    dismissReferralTransfer,
    doctorDeptFilter,
    doctorQueueSearch,
    doctorVisitTypeFilter,
    examSuggestions,
    examValues,
    familyHistory,
    finishConsultation,
    followUpAdvice,
    generateAIPrescription,
    generateDischargeSummary,
    getDeliveryDraft,
    getLivePlanPatient,
    getPickedDischargeMeds,
    getReferralQueue,
    isReferralForMe,
    handleImageUpload,
    handleIpdMedInputChange,
    ipdAdviceInputs,
    ipdDeptFilter,
    ipdEditingDateFor,
    ipdExpandedIds,
    ipdInvestigationInputs,
    ipdMedInputs,
    ipdPatientMatchesFilters,
    ipdProcedureInputs,
    ipdReferralPatientId,
    ipdSearch,
    ipdWardFilter,
    ipdWardSearch,
    isListening,
    manualAdviceInput,
    manualDiagnosis,
    manualHistory,
    manualInvestigation,
    manualNegInput,
    manualProcedureInput,
    medDosage,
    medDuration,
    medName,
    negHistoryText,
    negativeHistoryAnswers,
    nonPharmManagement,
    openDischargeModal,
    openDurationFor,
    planSubTab,
    posHistoryText,
    prescriptions,
    previousHistory,
    recommendReferralTransfer,
    referralAdviceInputs,
    referralDeptSearch,
    referralReason,
    referralTargetDept,
    referralTargetDoctor,
    removeClinicalImage,
    removeInvestigation,
    removeIpdAdvice,
    removeIpdDay,
    removeIpdInvestigation,
    removeIpdMedication,
    removeIpdProcedure,
    removeMedicine,
    removeNonPharmItem,
    removePreviousHistoryItem,
    renderCourseBadge,
    renderManualDiagnosisBox,
    requiresIVAdmission,
    routeOverride,
    runAIEngine,
    runExamSuggestionEngine,
    saveDeliveryDetails,
    selectedAiLabs,
    selectedDdx,
    selectedInvestigations,
    selectedNegativeHistory,
    selectedPatientId,
    selectedSymptoms,
    sendDiagnosisLabsToLab,
    sendReferralAdvice,
    sendToLab,
    setAcceptedDiagnosis,
    setAdmissionExpectedDays,
    setAdmissionProcedureText,
    setAiError,
    setAiExamError,
    setAiExamLoading,
    setAiLoading,
    setAiResult,
    setAiRouteOfCare,
    setAiRxError,
    setAiRxLoading,
    setClinicalImages,
    setConsentGiverName,
    setConsentMobile,
    setConsentReason,
    setConsentRelation,
    setConsultStep,
    setDeliveryField,
    setDeliveryFormInputs,
    setDischargeExtraMed,
    setDischargeMedsDraft,
    setDischargeOutcome,
    setDischargePatient,
    setDischargeStep,
    setDischargeSummary,
    setDischargeSummaryError,
    setDischargeSummaryLoading,
    setDoctorDeptFilter,
    setDoctorQueueSearch,
    setDoctorVisitTypeFilter,
    setDuration,
    setExamSuggestions,
    setExamValue,
    setExamValues,
    setFamilyHistory,
    setFollowUpAdvice,
    setIpdAdviceInputs,
    setIpdDeptFilter,
    setIpdEditingDateFor,
    setIpdExpandedIds,
    setIpdInvestigationInputs,
    setIpdMedInputs,
    setIpdProcedureInputs,
    setIpdProcedureOutcome,
    setIpdReferralPatientId,
    setIpdSearch,
    setIpdWardFilter,
    setIpdWardSearch,
    setIsListening,
    setManualAdviceInput,
    setManualDiagnosis,
    setManualHistory,
    setManualInvestigation,
    setManualNegInput,
    setManualProcedureInput,
    setMedDosage,
    setMedDuration,
    setMedName,
    setNegativeHistoryAnswer,
    setNegativeHistoryAnswers,
    setNonPharmManagement,
    setNoteType,
    setOpenDurationFor,
    setPlanSubTab,
    setPrescriptions,
    setPreviousHistory,
    setReferralAdviceInputs,
    setReferralDeptSearch,
    setReferralReason,
    setReferralTargetDept,
    setReferralTargetDoctor,
    setRouteOverride,
    setSelectedAiLabs,
    setSelectedDdx,
    setSelectedInvestigations,
    setSelectedNegativeHistory,
    setSelectedPatientId,
    setSelectedSymptoms,
    setShowAdmissionRequestModal,
    setShowDischargeModal,
    setShowReferralForm,
    setSymptomDurations,
    setSymptomFilter,
    setSymptomSearch,
    setSymptomsLineInHistory,
    sharePrescription,
    showAdmissionRequestModal,
    showDischargeModal,
    showReferralForm,
    startVoiceInput,
    symptomDurations,
    symptomFilter,
    symptomSearch,
    symptomsLineInHistory,
    syncSymptomsIntoHistory,
    toggleAiLab,
    toggleDdxSelection,
    toggleInvestigation,
    toggleIpdExpanded,
    toggleSymptom,
    updateClinicalImageFindings,
    updateDischargeMed,
    updateIpdDayDate,
  };
  return <ConsultationContext.Provider value={value}>{children}</ConsultationContext.Provider>;
}

export function useConsultation() {
  const ctx = useContext(ConsultationContext);
  if (!ctx) throw new Error('useConsultation must be used inside <ConsultationProvider>');
  return ctx;
}
