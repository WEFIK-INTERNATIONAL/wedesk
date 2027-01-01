import { fill } from "./i18n/common.ts";
import type { Dict, Locale } from "./i18n/index.ts";
import { MAX_COPIES, MAX_JOB_BYTES } from "./limits.ts";

/**
 * What a shop's own help page says to its customers. {send} stands for the word on that button in the same language, see
 * i18n/en.ts, so this page can never name a button that is called something else. [[…]] is something to tap, as in help.ts.
 */
export type CustomerAnswer = { title: string; text?: string; steps?: string[] };
type Guide = Record<(typeof QUESTIONS)[number], CustomerAnswer>;
/** In this order on the page. */
export const QUESTIONS = ["send", "settings", "wrong", "price", "progress", "number", "service", "delete", "whatsapp", "password", "upload", "choose", "refused", "paused"] as const;

const TOGETHER = MAX_JOB_BYTES / 1024 / 1024;

export const GUIDES: Record<Locale, Guide> = {
  en: {
    send: {
      title: "Send files to print",
      steps: ["Tap [[{send_files}]] on the shop's page.", "Tap [[{choose_files}]] and pick your files. They are on their way at once, and you can go on.", "Choose how it should be printed, for example in colour, and how many copies.", "Tap [[{send}]]. You get a number with 4 digits.", "Show this number at the counter."],
    },
    settings: {
      title: "Copies, colour and pages",
      steps: [`You can have up to ${MAX_COPIES} copies of each file.`, "Several files, and each one different? Switch on [[{each_file}]].", "Only some pages? Tap [[{some_pages}]] and write them like this: 1-3, 5. With several files do the step above first.", "Binding or another paper? Write it into the note for the shop."],
    },
    wrong: { title: "I picked the wrong file", text: "Tap the cross next to the file. If you have sent it already, tap [[{delete_files}]] on the page with your number and send the right one." },
    price: { title: "What does it cost?", text: "The price on the page is an estimate. The shop tells you the final price, and you pay at the counter as always." },
    progress: { title: "How far is my job?", text: "Keep the page with your number open. Its colour changes by itself. You can also tap [[{check_number}]] on the shop's page and type the 4 digits." },
    number: { title: "I lost my number", text: "Scan the code again with the same phone, the same way as before. Your numbers stand at the top of the page. Next time take a screenshot, or tap [[{share}]]." },
    service: { title: "PAN, Aadhaar and other services", text: "Tap the service on the shop's page. You see the price and the papers to bring. Tap [[{get_number}]] and come to the counter with your papers. You do not have to give your name or phone number." },
    delete: { title: "When are my files deleted?", text: "They delete themselves. If you want it earlier, open the page with your number and tap [[{delete_files}]]. Then the shop can no longer print them." },
    whatsapp: { title: "{help_title}", text: "{help_text}" },
    password: { title: "My PDF has a password", text: "{locked}" },
    upload: { title: "The upload stops or takes very long", text: "Keep the page open and go where the signal is better. It goes on by itself. If you read “{upload_failed}”, tap [[{try_again}]]." },
    choose: { title: "Nothing happens when I choose a file", text: "The page is probably open inside another app. Scan the code with your phone's camera, or open the page in Chrome or Safari." },
    refused: { title: "My file is not accepted", text: `{choose_hint} All files together may have ${TOGETHER} MB. Send more in a second job. Save a Word or Excel file as PDF first.` },
    paused: { title: "“{paused_title}”", text: "{paused_text}" },
  },
  hi: {
    send: {
      title: "प्रिंट के लिए फ़ाइल कैसे भेजें",
      steps: ["दुकान के पेज पर [[{send_files}]] दबाएँ।", "[[{choose_files}]] दबाएँ और अपनी फ़ाइल चुनें। फ़ाइल तुरंत जाने लगती है और आप आगे बढ़ सकते हैं।", "चुनें कि प्रिंट कैसा चाहिए, जैसे कलर में, और कितनी कॉपी।", "[[{send}]] दबाएँ। आपको 4 अंकों का नंबर मिलेगा।", "काउंटर पर यह नंबर दिखाएँ।"],
    },
    settings: {
      title: "कॉपी, कलर और पेज",
      steps: [`हर फ़ाइल की ${MAX_COPIES} कॉपी तक मिल सकती है।`, "कई फ़ाइलें हैं और हर एक अलग तरह से चाहिए? [[{each_file}]] चालू करें।", "सिर्फ़ कुछ पेज चाहिए? [[{some_pages}]] दबाएँ और ऐसे लिखें: 1-3, 5। कई फ़ाइलें हों, तो पहले ऊपर वाला काम करें।", "बाइंडिंग या दूसरा काग़ज़ चाहिए, तो दुकान के लिए संदेश में लिखें।"],
    },
    wrong: { title: "मैंने ग़लत फ़ाइल चुन ली", text: "फ़ाइल के पास वाला क्रॉस दबाएँ। अगर फ़ाइल भेज दी है, तो अपने नंबर वाले पेज पर [[{delete_files}]] दबाएँ और सही फ़ाइल भेजें।" },
    price: { title: "कितना लगेगा?", text: "पेज पर दिखने वाला दाम अंदाज़ा है। सही दाम दुकान बताएगी। पैसे आप पहले की तरह काउंटर पर देते हैं।" },
    progress: { title: "मेरा काम कहाँ तक पहुँचा?", text: "अपने नंबर वाला पेज खुला रखें। उसका रंग अपने आप बदलता है। या दुकान के पेज पर [[{check_number}]] दबाएँ और 4 अंक लिखें।" },
    number: { title: "मेरा नंबर खो गया", text: "उसी फ़ोन से, पहले की तरह ही, कोड फिर से स्कैन करें। आपके नंबर पेज पर सबसे ऊपर दिखते हैं। अगली बार स्क्रीनशॉट ले लें, या [[{share}]] दबाएँ।" },
    service: { title: "PAN, आधार और दूसरी सेवाएँ", text: "दुकान के पेज पर सेवा चुनें। वहाँ दाम और ज़रूरी काग़ज़ लिखे हैं। [[{get_number}]] दबाएँ और काग़ज़ लेकर काउंटर पर आइए। नाम या फ़ोन नंबर देना ज़रूरी नहीं है।" },
    delete: { title: "मेरी फ़ाइल कब हटती है?", text: "फ़ाइल अपने आप हट जाती है। पहले हटानी हो, तो अपने नंबर वाला पेज खोलें और [[{delete_files}]] दबाएँ। फिर दुकान उसे प्रिंट नहीं कर पाएगी।" },
    whatsapp: { title: "{help_title}", text: "{help_text}" },
    password: { title: "मेरी PDF में पासवर्ड है", text: "{locked}" },
    upload: { title: "अपलोड रुक जाता है या बहुत देर लगती है", text: "पेज खुला रखें और वहाँ जाएँ जहाँ नेटवर्क अच्छा हो। अपलोड अपने आप आगे बढ़ता है। अगर “{upload_failed}” लिखा आए, तो [[{try_again}]] दबाएँ।" },
    choose: { title: "फ़ाइल चुनने पर कुछ नहीं होता", text: "पेज शायद किसी दूसरे ऐप के अंदर खुला है। कोड को फ़ोन के कैमरे से स्कैन करें, या पेज को Chrome या Safari में खोलें।" },
    refused: { title: "मेरी फ़ाइल नहीं ली जा रही", text: `{choose_hint} सब फ़ाइलें मिलाकर ${TOGETHER} MB तक हो सकती हैं। ज़्यादा हों, तो दो बार में भेजें। Word या Excel की फ़ाइल को पहले PDF में सेव करें।` },
    paused: { title: "“{paused_title}”", text: "{paused_text}" },
  },
  bn: {
    send: {
      title: "প্রিন্টের জন্য ফাইল কীভাবে পাঠাবেন",
      steps: ["দোকানের পেজে [[{send_files}]] টিপুন।", "[[{choose_files}]] টিপে আপনার ফাইল বেছে নিন। ফাইল সঙ্গে সঙ্গে যেতে শুরু করে, আপনি পরের ধাপে যেতে পারেন।", "প্রিন্ট কেমন হবে, যেমন কালারে, আর কত কপি, সেটা বেছে নিন।", "[[{send}]] টিপুন। আপনি 4 সংখ্যার একটা নম্বর পাবেন।", "কাউন্টারে এই নম্বরটা দেখান।"],
    },
    settings: {
      title: "কপি, কালার আর পেজ",
      steps: [`প্রতি ফাইলের ${MAX_COPIES}টা পর্যন্ত কপি নিতে পারেন।`, "কয়েকটা ফাইল, আর প্রতিটা আলাদাভাবে চাই? [[{each_file}]] চালু করুন।", "শুধু কয়েকটা পেজ চাই? [[{some_pages}]] টিপে এভাবে লিখুন: 1-3, 5। কয়েকটা ফাইল থাকলে আগে উপরের কাজটা করুন।", "বাইন্ডিং বা অন্য কাগজ লাগলে দোকানের জন্য লেখার জায়গায় লিখুন।"],
    },
    wrong: { title: "ভুল ফাইল বেছে ফেলেছি", text: "ফাইলের পাশের ক্রস চিহ্নটা টিপুন। পাঠিয়ে ফেলে থাকলে আপনার নম্বরের পেজে [[{delete_files}]] টিপুন আর ঠিক ফাইলটা পাঠান।" },
    price: { title: "কত লাগবে?", text: "পেজে যে দাম দেখায় সেটা আন্দাজ। ঠিক দাম দোকান বলবে। টাকা আগের মতোই কাউন্টারে দেবেন।" },
    progress: { title: "আমার কাজ কতদূর?", text: "আপনার নম্বরের পেজটা খুলে রাখুন। রং নিজে থেকেই বদলায়। অথবা দোকানের পেজে [[{check_number}]] টিপে 4টা সংখ্যা লিখুন।" },
    number: { title: "আমার নম্বর হারিয়ে গেছে", text: "একই ফোনে, আগের মতো করেই, কোডটা আবার স্ক্যান করুন। আপনার নম্বর পেজের একদম উপরে দেখাবে। পরের বার স্ক্রিনশট নিয়ে রাখুন, অথবা [[{share}]] টিপুন।" },
    service: { title: "PAN, আধার ও অন্য পরিষেবা", text: "দোকানের পেজে পরিষেবাটা বেছে নিন। সেখানে দাম আর কী কী কাগজ লাগবে লেখা আছে। [[{get_number}]] টিপুন আর কাগজপত্র নিয়ে কাউন্টারে আসুন। নাম বা ফোন নম্বর না দিলেও চলবে।" },
    delete: { title: "আমার ফাইল কখন মুছে যায়?", text: "ফাইল নিজে থেকেই মুছে যায়। আগে মুছতে চাইলে আপনার নম্বরের পেজ খুলে [[{delete_files}]] টিপুন। তাহলে দোকান আর প্রিন্ট করতে পারবে না।" },
    whatsapp: { title: "{help_title}", text: "{help_text}" },
    password: { title: "আমার PDF-এ পাসওয়ার্ড আছে", text: "{locked}" },
    upload: { title: "আপলোড থেমে যায় বা খুব দেরি হয়", text: "পেজটা খুলে রাখুন আর যেখানে নেটওয়ার্ক ভালো সেখানে যান। আপলোড নিজে থেকেই এগোবে। “{upload_failed}” লেখা এলে [[{try_again}]] টিপুন।" },
    choose: { title: "ফাইল বাছতে গেলে কিছু হয় না", text: "পেজটা হয়তো অন্য একটা অ্যাপের ভিতরে খুলেছে। ফোনের ক্যামেরা দিয়ে কোড স্ক্যান করুন, অথবা পেজটা Chrome বা Safari-তে খুলুন।" },
    refused: { title: "আমার ফাইল নিচ্ছে না", text: `{choose_hint} সব ফাইল মিলিয়ে ${TOGETHER} MB পর্যন্ত হতে পারে। বেশি হলে দুবারে পাঠান। Word বা Excel ফাইল আগে PDF হিসেবে সেভ করুন।` },
    paused: { title: "“{paused_title}”", text: "{paused_text}" },
  },
};

/** One language, with the words of the buttons filled in. */
export function customerGuide(locale: Locale, dict: Dict): (CustomerAnswer & { id: string })[] {
  return QUESTIONS.map((id) => {
    const { title, text, steps } = GUIDES[locale][id];
    return { id, title: fill(title, dict), text: text && fill(text, dict), steps: steps?.map((step) => fill(step, dict)) };
  });
}
