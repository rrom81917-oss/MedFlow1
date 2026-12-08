// domain/labTests.js
// Pure business rules. No React, no I/O, no component state: input in, output out. Unit-tested.
// Extracted verbatim from App.jsx (refactor Phase 1).

export const splitLabResults = (labResultsStr) => {
  if (!labResultsStr) return { previous: [], current: '' };
  const parts = labResultsStr.split('; ').filter(Boolean);
  return { previous: parts.slice(0, -1), current: parts[parts.length - 1] || '' };
};

export const getBilledTestNames = (p) =>
  (p.labBills || []).filter(b => !b.closed).flatMap(b => (b.items || []).map(i => i.name));

// ---- moved from App.jsx (Phase 5) ----
export const TEST_CATEGORY_KEYWORDS = {
  Radiology: [
    'x-ray', 'xray', 'x ray', 'radiograph', 'radiography', 'cxr', 'axr', 'kud', 'kub',
    'usg', 'ultrasound', 'ultrasonography', 'sonography', 'sono', 'doppler', 'anomaly scan',
    'nt scan', 'nuchal translucency', 'tvs', 'tas',
    'ct', 'ct scan', 'hrct', 'cect', 'ncct', 'ct angio', 'ct angiography',
    'mri', 'mra', 'mrv', 'mrcp',
    'echo', '2d echo', 'echocardiography', 'echocardiogram',
    'ecg', 'ekg', 'tmt', 'treadmill', 'holter', 'eeg', 'emg', 'ncv', 'nerve conduction',
    'mammography', 'mammogram', 'dexa', 'bmd', 'bone density',
    'fluoroscopy', 'barium', 'barium swallow', 'barium meal',
    'pft', 'spirometry', 'pulmonary function',
    'chest pa', 'pa view', 'ap view', 'lateral view',
    'angiography', 'angiogram', 'venogram', 'venography',
    'scan', 'imaging', 'radiology',
  ],

  Microbiology: [
    'culture', 'sensitivity', 'c/s', 'c&s', 'gram stain', 'afb', 'zn stain', 'mantoux', 'montoux',
    'cbnaat', 'gene xpert', 'genexpert', 'truenat', 'nat test', 'tb gold', 'quantiferon',
    'widal', 'malaria', 'mp', 'smear for mp', 'peripheral smear for mp', 'malaria antigen',
    'dengue', 'ns1', 'dengue igm', 'dengue igg', 'chikungunya', 'typhidot', 'leptospira', 'scrub typhus',
    'covid', 'rt-pcr', 'rtpcr', 'rapid antigen', 'rat', 'covid antigen', 'h1n1', 'swine flu',
    'stool routine', 'stool examination', 'stool r/m', 'stool r m', 'stool occult',
    'stool microscopy', 'stool ova', 'ova and cyst', 'ova cyst', 'amoeba',
    'urine culture', 'blood culture', 'sputum', 'sputum culture', 'sputum afb',
    'pus culture', 'wound swab', 'swab', 'throat swab', 'nasal swab', 'vaginal swab', 'ear swab',
    'vdrl', 'rpr', 'tpha', 'hbsag', 'hcv', 'hiv', 'elisa', 'torch', 'aso', 'ra factor', 'ana',
    'fungal', 'koh', 'india ink', 'kit test', 'antigen test', 'antibody test', 'serology',
  ],

  Biochemistry: [
    'lft', 'liver function', 'bilirubin', 'sgot', 'ast', 'sgpt', 'alt', 'ggt',
    'alkaline phosphatase', 'alp', 'total protein', 'serum protein', 'albumin', 'globulin', 'a/g ratio',
    'rft', 'kft', 'renal function', 'kidney function', 'serum creatinine', 'creatinine',
    'blood urea', 'urea', 'bun', 'uric acid', 'microalbumin', 'urine protein',
    'blood sugar', 'rbs', 'fbs', 'ppbs', 'pp2bs', 'ogtt', 'gct', 'hba1c', 'glycated hemoglobin',
    'glucose', 'random blood sugar', 'fasting blood sugar',
    'lipid profile', 'lipid', 'cholesterol', 'triglycerides', 'hdl', 'ldl', 'vldl',
    'electrolyte', 'serum electrolytes', 'sodium', 'na+', 'potassium', 'k+', 'chloride', 'cl-',
    'calcium', 'serum calcium', 'ionic calcium', 'phosphorus', 'magnesium',
    'crp', 'c-reactive protein', 'hs-crp', 'procalcitonin', 'ferritin', 'serum ferritin',
    'troponin', 'trop-i', 'trop-t', 'ck-mb', 'cpk', 'bnp', 'nt-probnp', 'homocysteine',
    'amylase', 'lipase', 'ldh', 'serum iron', 'iron studies', 'tibc', 'transferrin',
    'vitamin b12', 'vit b12', 'vitamin d', 'vit d', '25-oh vitamin d', 'folate', 'folic acid',
    'tsh', 't3', 't4', 'ft3', 'ft4', 'thyroid profile', 'hormone', 'thyroid stimulating hormone', 'thyroid function', 'anti tpo',
    'beta hcg', 'b-hcg', 'bhcg', 'lh', 'fsh', 'prolactin', 'testosterone', 'amh', 'cortisol',
    'psa', 'cea', 'ca-125', 'ca 125', 'ca 19-9', 'afp', 'metabolic panel', 'basic metabolic',
    'comprehensive metabolic', 'ammonia', 'lactate', 'abg', 'vbg', 'arterial blood gas',
  ],

  

      'Blood Bank': [
    'blood group', 'abo', 'rh typing', 'cross match', 'crossmatch', 'coombs', 'ict', 'dct',
    'blood bank', 'blood transfusion', 'prbc', 'ffp', 'platelet transfusion', 'cryoprecipitate',
  ],

  Pathology: [
    'cbc', 'complete blood count', 'hemogram', 'cbc with esr', 'esr',
    'erythrocyte sedimentation', 'hemoglobin', 'hb', 'hb%', 'blood count',
    'platelet', 'plt', 'tlc', 'total leukocyte', 'wbc', 'rbc', 'dlc', 'differential leukocyte',
    'aec', 'absolute eosinophil', 'reticulocyte', 'retic count',
    'pcv', 'hematocrit', 'mcv', 'mch', 'mchc', 'rdw', 'mpv',
    'peripheral smear', 'ps for study', 'ps for mp', 'blood smear', 'bone marrow',
    'coagulation', 'pt', 'pt-inr', 'inr', 'aptt', 'ptt', 'bleeding time', 'd-dimer',
    'clotting time', 'bt', 'ct', 'fibrinogen', 'coagulation profile', 'fdp',
    'blood group', 'abo', 'rh typing', 'cross match', 'coombs', 'ict', 'dct',
    'urine routine', 'urine r/m', 'urine r m', 'urine complete', 'urine microscopy',
    'urine analysis', 'urinalysis', 'urine pregnancy', 'upt', 'semen analysis',
    'biopsy', 'histopathology', 'hpe', 'cytology', 'fnac',
    'pap smear', 'fluid analysis', 'csf routine', 'csf analysis',
    'pleural fluid', 'ascitic fluid', 'synovial fluid',
  ]
};

export const getTestCategory = (testName) => {
  const lower = (testName || '').toLowerCase();
  for (const [category, keywords] of Object.entries(TEST_CATEGORY_KEYWORDS)) {
    const matched = keywords.some(kw => {
     
      if (kw.includes(' ') || kw.includes('-') || kw.includes('/')) {
        return lower.includes(kw);
      }
      const re = new RegExp(`\\b${kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
      return re.test(lower);
    });
    if (matched) return category;
  }
  return 'Other';
};

export const labCategoryMatches = (filter, testName) => {
const cat = getTestCategory(testName);
if (!filter || filter === 'All') return true;
if (filter === 'Common Lab') return cat !== 'Radiology'; // Path + Micro + Biochem + Other
return cat === filter;
};

// ---- moved from App.jsx (Phase 5) ----
export const LAB_TEST_PARAMS = {
  "Complete Blood Count (CBC)": [
    { name: "Hemoglobin (Hb)", ref: "12-16 g/dL (F), 13-17 g/dL (M)" },
    { name: "WBC Count", ref: "4000-11000 /µL" },
    { name: "Neutrophiles Count", ref: "2500-7000 /µL or 40%-60%" },
    { name: "Lymphocytes Count", ref: "1000-4800 /µL or 20%-40%" },
    { name: "Monocytes Count", ref: "200-800 /µL or 2%-8%" },
    { name: "Eosinophils Count", ref: "<500 /µL or 1%-4%" },
    { name: "Basophiles Count", ref: "<300 /µL or 0.5%-1%" },
    { name: "Platelet Count", ref: "1.5-4.5 lakh/µL" },
    { name: "MPV", ref: "7-9 fL" },
    { name: "RBC Count", ref: "4.5-5.5 million/µL" },
    { name: "MCV", ref: "80-100 fL" },
    { name: "MCH", ref: "27-31 pg/cell" },
    { name: "MCHC", ref: "32-36 g/dL" },
    { name: "RDW", ref: "11.5%-15.00 %" },
    { name: "Hematocrit (PCV)", ref: "36-46%" },
  ],
  "Blood Culture": [
    { name: "Culture Result", ref: "No growth" },
    { name: "Organism Identified", ref: "N/A" },
  ],
  "Erythrocyte Sedimentation Rate (ESR)": [
    { name: "ESR", ref: "0-20 mm/hr" },
  ],
  "Liver Function Test (LFT)": [
    { name: "SGOT (AST)", ref: "5-40 U/L" },
    { name: "SGPT (ALT)", ref: "7-56 U/L" },
    { name: "Bilirubin (Total)", ref: "0.3-1.2 mg/dL" },
  ],
  "Renal Function Test (RFT)": [
    { name: "Blood Urea", ref: "7-20 mg/dL" },
    { name: "Serum Creatinine", ref: "0.6-1.2 mg/dL" },
  ],
  "Random Blood Sugar": [
    { name: "RBS", ref: "70-140 mg/dL" },
  ],
"Coagulation profile": [
  { name: "PT", ref: "11-13.5 sec" },
  { name: "INR", ref: "0.8-1.1 sec" },
  { name: "aPTT", ref: "30-40 sec" },
  { name: "Fibrinogen", ref: "200-400mg/dL" },
  { name: "D-Dimer", ref: "<0.5 mcg/mL" },
],
};

export const getTestParams = (testName) => {
  const t = testName.toLowerCase();
  const found = Object.keys(LAB_TEST_PARAMS).find(key => {
    const main = key.split(' (')[0].toLowerCase();
    const alias = (key.match(/\(([^)]+)\)/) || [])[1]?.toLowerCase();
    return t.includes(main) || (alias && new RegExp(`\\b${alias}\\b`).test(t));
  });
  return found ? LAB_TEST_PARAMS[found] : [{ name: testName, ref: "" }];
};
