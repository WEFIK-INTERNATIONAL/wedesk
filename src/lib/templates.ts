import type { Service } from "./db/schema.ts";

/**
 * Ready-made services, so a new shop does not start from an empty page. Checked against official sites in
 * December 2026. No template states a government fee: those change, and the shop must look them up.
 * `tip` is for the shop owner only.
 *
 * Train tickets are missing on purpose. Only authorised IRCTC agents may book them for others.
 */
export type Template = Pick<Service, "name" | "category" | "about" | "documents" | "duration" | "officialUrl"> & { key: string; tip?: string };

const ID = "ID and certificates";
const PLANS = "Government schemes";
const FORMS = "Forms and exams";
const PAPER = "Copy and binding";
const BILLS = "Bills";

const AADHAAR_OTP = "Phone with the number linked to Aadhaar (for OTP)";
const PHOTO = "1 passport-size photo";

export const TEMPLATES: Template[] = [
  {
    key: "pan-new",
    name: "PAN card, new",
    category: ID,
    about: "We fill in and submit the online application for a new PAN card.",
    documents: ["Aadhaar card", "Date of birth proof (birth certificate or Class 10 certificate)", PHOTO, AADHAAR_OTP],
    duration: "About 20 minutes at the shop",
    officialUrl: "https://www.pan.utiitsl.com/",
    tip: "The form changed in April 2026 (Form 93 replaced 49A). Check the document list on the portal.",
  },
  {
    key: "pan-correction",
    name: "PAN card, correction",
    category: ID,
    about: "We submit the online form to correct a name, date of birth or address on your PAN card.",
    documents: ["PAN card or PAN number", "Aadhaar card", "Proof of the change, such as a marriage certificate for a new name", PHOTO],
    duration: "About 20 minutes at the shop",
    officialUrl: "https://www.pan.utiitsl.com/",
    tip: "The papers needed depend on what is being corrected.",
  },
  {
    key: "aadhaar-pvc",
    name: "Aadhaar PVC card order",
    category: ID,
    about: "We order the plastic Aadhaar card from UIDAI. It arrives by Speed Post.",
    documents: ["Aadhaar number", AADHAAR_OTP],
    duration: "About 10 minutes at the shop",
    officialUrl: "https://uidai.gov.in/",
    tip: "Without a linked mobile number the customer must visit an Aadhaar centre first.",
  },
  {
    key: "aadhaar-address",
    name: "Aadhaar address change",
    category: ID,
    about: "We upload your new address proof on the myAadhaar website.",
    documents: ["Aadhaar number", AADHAAR_OTP, "Proof of the new address (bank passbook, voter ID or ration card)"],
    duration: "About 20 minutes at the shop. UIDAI can take up to 90 days",
    officialUrl: "https://myaadhaar.uidai.gov.in/",
    tip: "The proof must show the customer's own name and the new address.",
  },
  {
    key: "voter-new",
    name: "Voter ID, new",
    category: ID,
    about: "We fill in Form 6 on the voters' website for a first voter ID card.",
    documents: ["Age proof (Aadhaar, Class 10 certificate or birth certificate)", "Address proof (Aadhaar, ration card or bank passbook)", PHOTO],
    duration: "About 30 minutes at the shop",
    officialUrl: "https://voters.eci.gov.in/",
  },
  {
    key: "passport",
    name: "Passport form and appointment",
    category: ID,
    about: "We fill in the online form and book your appointment. You visit the Passport Seva Kendra yourself.",
    documents: ["Aadhaar card", "Date of birth proof (birth certificate or Class 10 certificate)"],
    duration: "About 45 minutes at the shop",
    officialUrl: "https://www.passportindia.gov.in/",
    tip: "Papers differ for a fresh passport, a renewal and a child. Use the Document Advisor on the portal.",
  },
  {
    key: "learner-licence",
    name: "Learner's driving licence",
    category: ID,
    about: "We fill in the application on the Sarathi website and book your RTO slot.",
    documents: ["Aadhaar card", "Class 10 marksheet or other age proof", "2 passport-size photos"],
    duration: "About 30 minutes at the shop",
    officialUrl: "https://sarathi.parivahan.gov.in/",
    tip: "Fees and rules differ by state.",
  },
  {
    key: "income-certificate",
    name: "Income certificate",
    category: ID,
    about: "We apply on your state's e-District website.",
    documents: ["Aadhaar card", "Address proof (ration card or electricity bill)", "Salary slip or income declaration", PHOTO],
    duration: "",
    officialUrl: "",
    tip: "Add your own state's e-District link and check its document list.",
  },
  {
    key: "caste-certificate",
    name: "Caste certificate",
    category: ID,
    about: "We apply on your state's e-District website.",
    documents: ["Aadhaar card", "Address proof (ration card, voter ID or electricity bill)", "A family member's caste certificate, if there is one", PHOTO],
    duration: "",
    officialUrl: "",
    tip: "Add your own state's e-District link and check its document list.",
  },
  {
    key: "ayushman",
    name: "Ayushman card",
    category: PLANS,
    about: "We check whether your family is covered and apply for the card.",
    documents: ["Aadhaar card", AADHAAR_OTP, "Ration card or family ID"],
    duration: "About 20 minutes at the shop",
    officialUrl: "https://beneficiary.nha.gov.in/",
    tip: "Not every family qualifies. Check before you charge.",
  },
  {
    key: "pm-kisan",
    name: "PM-KISAN registration",
    category: PLANS,
    about: "We register farmers on the PM-KISAN website and complete the e-KYC.",
    documents: ["Aadhaar card", AADHAAR_OTP, "Bank passbook", "Land record"],
    duration: "About 30 minutes at the shop",
    officialUrl: "https://pmkisan.gov.in/",
    tip: "Some states also ask for a Farmer ID.",
  },
  {
    key: "e-shram",
    name: "e-Shram card",
    category: PLANS,
    about: "We register workers on the e-Shram website and print the card.",
    documents: ["Aadhaar card", AADHAAR_OTP, "Bank account number and IFSC"],
    duration: "About 15 minutes at the shop",
    officialUrl: "https://eshram.gov.in/",
  },
  {
    key: "life-certificate",
    name: "Life certificate for pension",
    category: PLANS,
    about: "We make your Jeevan Pramaan digital life certificate with a fingerprint or face scan.",
    documents: ["Aadhaar number", AADHAAR_OTP, "PPO number", "Pension bank account number"],
    duration: "About 15 minutes at the shop",
    officialUrl: "https://jeevanpramaan.gov.in/",
    tip: "Needs a registered fingerprint or iris device, or the face app on a phone.",
  },
  {
    key: "exam-form",
    name: "Exam or job form",
    category: FORMS,
    about: "We fill in and submit online exam and job application forms.",
    documents: ["The exam or job notice", "Aadhaar card", "Marksheets", "Category certificate, if you have one", "Photo and signature", "Your own phone and email (for OTP)"],
    duration: "",
    officialUrl: "",
  },
  {
    key: "admission-form",
    name: "College admission form",
    category: FORMS,
    about: "We fill in and submit online admission forms for colleges and universities.",
    documents: ["Admission notice", "Aadhaar card", "Class 10 and 12 marksheets", "Transfer certificate", "Category certificate, if you have one", "Photo and signature", "Your own phone and email (for OTP)"],
    duration: "",
    officialUrl: "",
  },
  {
    key: "resume",
    name: "Resume typing",
    category: FORMS,
    about: "We type your resume from your notes and print it.",
    documents: ["Your notes or old resume"],
    duration: "About 30 minutes",
    officialUrl: "",
  },
  { key: "photocopy", name: "Photocopy", category: PAPER, about: "Copies of your papers on A4.", documents: [], duration: "", officialUrl: "" },
  { key: "scan", name: "Scan to PDF", category: PAPER, about: "We scan your papers and send you a PDF.", documents: ["The papers to scan"], duration: "About 5 minutes", officialUrl: "" },
  {
    key: "passport-photo",
    name: "Passport-size photos",
    category: PAPER,
    about: "We take and print photos for forms and ID cards.",
    documents: [],
    duration: "About 15 minutes",
    officialUrl: "",
    tip: "Photo size and background differ from form to form.",
  },
  { key: "lamination", name: "Lamination", category: PAPER, about: "A clear plastic cover for cards and papers.", documents: [], duration: "About 5 minutes", officialUrl: "" },
  { key: "spiral", name: "Spiral binding", category: PAPER, about: "Projects, reports and notes bound with a spiral.", documents: [], duration: "About 20 minutes", officialUrl: "" },
  {
    key: "electricity",
    name: "Electricity bill payment",
    category: BILLS,
    about: "We pay your electricity bill online and print the receipt.",
    documents: ["Electricity bill or consumer number"],
    duration: "About 10 minutes",
    officialUrl: "",
  },
];
