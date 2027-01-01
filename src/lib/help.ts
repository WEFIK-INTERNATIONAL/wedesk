import type { IconName } from "@/components/icon";
import { MAX_COPIES, MAX_FILE_BYTES, MAX_FILES, MAX_JOB_BYTES } from "./limits.ts";
import type { Board } from "./look.ts";
import { estimate, formatMoney, type Rates } from "./price.ts";
import { AUTO, type PrintNote } from "./printer.ts";
import type { Status } from "./status.ts";

/**
 * What /help says to shop owners. In these texts [[Print]] is something to tap, **Ready** is bold and [words](#paper) is
 * a link. tests/help.test.ts checks that every button is still called what it is called here, so change them together.
 */
export type Entry = {
  /** Its address: /help#paper. The screens link to some of them. */
  id: string;
  title: string;
  /** What else people may type into the search. */
  words?: string;
  /** Only for problems. */
  why?: string;
  text?: string;
  picture?: Picture;
  /** The table of the paper colours, made from the site's own words. */
  colours?: true;
  steps?: string[];
  /** The same thing on different devices. */
  ways?: { name: string; steps: string[] }[];
  list?: string[];
  rows?: [string, string][];
  tips?: string[];
  careful?: string[];
};
/** In src/components/help/. The red numbers in it are explained by `marks`, in their order. scripts/help-pictures.mjs takes them. */
export type Picture = { name: PictureName; about: string; marks: string[] };
export type PictureName = "start" | "page" | "list" | "job" | "accept" | "printer" | "paper" | "history";
export type Chapter = { id: string; title: string; about: string; board: Board; icon: IconName; groups: { name?: string; entries: Entry[] }[] };

/** What each paper colour means for the shop. */
export const MEANING: Record<Exclude<Status, "draft">, string> = {
  received: "Nobody has started on it.",
  processing: "It is being printed, or somebody works on it.",
  ready: "It waits for the customer.",
  completed: "Handed over. It is in [[History]] now.",
  cancelled: "By you, or by the customer before you started.",
  expired: "The customer did not come in time. The files are deleted.",
};

const MB = 1024 * 1024;

// ---------------------------------------------------------------- start

const start: Entry[] = [
  {
    id: "open",
    title: "Open your shop",
    words: "register sign up new account link address begin",
    text: "You need an email address, and a phone or a computer. You do not have to install anything for this.",
    steps: [
      "Open wedesk.wefik.in, type your shop's name and tap [[Open my shop]].",
      "Look at your shop's link. It goes into your QR code and can never be changed later. If you want another one, tap [[Change]] now.",
      "Type your email and a password with at least 8 characters. Customers do not see your email.",
      "Tap [[Open my shop]]. Your page, your QR code and your job list are ready.",
    ],
    tips: ["Everything else can be changed at any time: the name, the address, the prices, the colour."],
  },
  {
    id: "log-in",
    title: "Log in",
    words: "login sign in enter open again",
    steps: ["Open wedesk.wefik.in and tap [[Log in]].", "Type the email and the password of your shop. [[Show]] lets you see what you type."],
    tips: ["You stay logged in on this phone or computer until nobody has used it for 30 days.", "It does not work? [Look here](#no-match)."],
  },
  {
    id: "first-day",
    title: "The first day, step by step",
    words: "setup set up begin checklist to do",
    text: "As long as no job is waiting, your job list shows what is still to do. Tap a line to do it.",
    picture: {
      name: "start",
      about: "The job list of a new shop, with a button to open the shop's page and five things to do.",
      marks: ["Opens your page the way a customer sees it. On a computer there is a QR code here, for your phone.", "What is done gets a green tick.", "Takes new jobs, or not.", "This help, on every page."],
    },
    steps: [
      "[[Add your print prices]]. Customers then see an estimate before they send. [More](#prices)",
      "[[Add your opening hours]]. [More](#hours)",
      "[[Choose the services you offer]], if you do more than printing. [More](#ready-made)",
      "[[Connect your printer]] to print a whole job with one press. You can also do this later. [More](#ways)",
      "[[Print the QR poster]] and put it where customers stand. [More](#poster)",
    ],
  },
  {
    id: "try",
    title: "Be your own first customer",
    words: "test demo practise",
    text: "Do this once before you put up the poster. Then you know what your customers see.",
    steps: [
      "On a phone tap [[Open my shop page]] in the empty job list. On a computer scan the code there with your phone.",
      "Tap [[Send files to print]], then [[Choose files]], and take any photo or PDF.",
      "Tap [[Send]]. You get a number with 4 digits.",
      "Look at your job list. The job is there. Open it and print it.",
      "Tap [[Ready]]. The page with the number turns green.",
      "Type 0 as the price, so that the test does not count, and tap [[Cash]]. The job is finished.",
    ],
  },
  {
    id: "home-screen",
    title: "Put WeDesk on your phone like an app",
    words: "install app icon shortcut play store",
    text: "WeDesk is a website, so you do not find it in an app store. It can still have its own picture on your home screen.",
    ways: [
      { name: "Android", steps: ["In WeDesk open [[Settings]] and go to **This phone or computer**.", "Tap [[Add]] next to “WeDesk on your home screen”.", "If that line is missing, tap the three dots of Chrome, then [[Add to Home screen]]."] },
      { name: "iPhone", steps: ["Open WeDesk in Safari and tap [[Share]], then [[Add to Home Screen]].", "Open WeDesk from the new picture and log in there once."] },
    ],
  },
  {
    id: "together",
    title: "Use a computer and a phone together",
    words: "second device staff same time two phones",
    text: "Log in with the same email and password on each of them. All show the same list, and what you change on one is on the others within half a minute.",
    tips: ["Your phone can press Print for a printer in the shop, even when you are not there. [How](#ways)"],
  },
  {
    id: "cannot",
    title: "What WeDesk does not do",
    words: "gst invoice bill receipt sms payment gateway online pay branch staff accounts excel scan copy",
    list: [
      "It does not take money. Customers pay you directly.",
      "It does not write a bill or a GST invoice.",
      "It does not send messages to customers. They see everything on the page with their number.",
      "It does not scan or copy. For this customers still bring their papers.",
      "One login is one shop. A second shop needs another email address.",
    ],
  },
];

// ---------------------------------------------------------------- the shop's page

const page: Entry[] = [
  {
    id: "see",
    title: "What customers see when they scan",
    words: "shop page website customer view",
    text: "The code opens your page in the customer's browser. They need no app, no account and no name.",
    picture: {
      name: "page",
      about: "The page of a shop on a customer's phone.",
      marks: [
        "English, Hindi or Bengali.",
        "Your name, in your colour. A logo stands next to it.",
        "Open or closed, and until when.",
        "Here they send files and get their number.",
        "Your prices for one page.",
        "For somebody who has a number and wants to know how far it is.",
        "Your services. A tap shows the papers to bring and the price.",
      ],
    },
    tips: ["Further down are your address, your hours and what happens to their files."],
  },
  {
    id: "details",
    title: "Your name, address and phone number",
    words: "contact call whatsapp map directions private",
    text: "Open [[Settings]], fill in what you want under **Your shop** and tap [[Save]].",
    rows: [
      ["Shop name", "On your page, on the poster and on the page with the customer's number."],
      ["One line about the shop", "Stands under the name."],
      ["Address", "Add a landmark. People look for it."],
      ["Google Maps link", "Gives customers the button “Directions”. In Google Maps open your shop, tap Share and copy the link. Leave it empty if your shop is not there."],
      ["Phone and WhatsApp for customers", "Give them the buttons “Call” and “WhatsApp”. Leave a box empty to keep that number private."],
      ["Language your page opens in", "For customers whose phone is not set to Hindi or Bengali."],
    ],
    tips: ["The name is printed on the poster. After you change it, print a new one. The old poster still opens your page."],
  },
  {
    id: "signboard",
    title: "Your colour and your logo",
    words: "design look brand picture image",
    steps: ["Open [[Settings]] and go to **Signboard**.", "Choose one of the eight colours.", "Tap [[Add a logo]] and take a JPG or PNG picture. A simple one looks best, because it is shown small.", "Tap [[Save]]. Your page and your poster have the new look."],
  },
  {
    id: "hours",
    title: "Opening hours",
    words: "time closed holiday lunch break midnight sunday",
    text: "Customers can send files at any time. The hours decide what happens to them.",
    list: [
      "Your page says whether you are open, and when you open again.",
      "A job that comes in while you are closed waits for you. The clock for deleting its files starts when you open.",
      "If you let jobs [print by themselves](#auto), they do so only while you are open.",
    ],
    steps: ["Open [[Settings]] and go to **Opening hours**.", "Switch on every day you open and type the times for Monday.", "Tap [[Use Monday's times for every open day]], then change the days that differ.", "Tap [[Save]]."],
    tips: ["Each day has one opening and one closing time. For a lunch break or a holiday use [the switch at the top](#pause).", "If you are open past midnight, type 23:59 as the closing time.", "Without hours your page does not say whether you are open. WeDesk then counts on 7 in the morning until 11 at night."],
  },
  {
    id: "poster",
    title: "Print the poster with the QR code",
    words: "a4 a5 wall counter scan sign",
    steps: [
      "Open [[QR code]] and tap [[A4 poster]] for the wall or [[A5 for the counter]].",
      "Tap [[Print]]. On a computer the button is called “Print poster”.",
      "In the print window choose the same paper size and no margins. If the colour of your shop is missing in the picture there, switch on background graphics.",
      "Put it where customers stand and scan it once yourself.",
    ],
    tips: ["Prices, hours and services are not on it, so it never gets old.", "No printer for this phone? Choose [[Save as PDF]] in the print window and send that file to a computer."],
  },
  {
    id: "code",
    title: "Only the code, or only the link",
    words: "visiting card sticker share png svg whatsapp home",
    text: "Open [[QR code]].",
    rows: [
      ["[[PNG picture]]", "For a visiting card or a sticker that you make yourself."],
      ["[[SVG for printers]]", "For a print shop that makes a large board. It stays sharp at every size."],
      ["[[Copy link]]", "Send it by WhatsApp. Customers can then send their files from home."],
    ],
    careful: ["Look at your poster now and then. If somebody sticks another code over it, customers send their papers to a stranger."],
  },
  {
    id: "pause",
    title: "Stop taking new jobs for a while",
    words: "power cut electricity close pause open paused holiday lunch switch busy",
    text: "For a power cut, a broken printer or a full counter.",
    steps: ["On a phone tap the switch at the top. “Open” changes to “Paused”. On a computer it is the switch [[Take new jobs]] on the left.", "Tap it again when you go on."],
    tips: ["Customers read “Not taking new jobs right now”. Jobs that were already sent stay in your list."],
  },
  {
    id: "languages",
    title: "English, Hindi and Bengali",
    words: "translate bangla language",
    text: "Your page, the page with the number and the poster are in all three languages. Your own screens are in English.",
    list: ["Customers switch at the top of the page.", "A phone that is set to Hindi or Bengali switches by itself.", "What you type yourself, such as a service, is shown the way you typed it."],
  },
];

// ---------------------------------------------------------------- prices and services

const RATES: Rates = { bw: { single: 200, double: 300 }, color: { single: 1000, double: null } };
const example = (pages: number, duplex: boolean, copies: number) => formatMoney(estimate(RATES, { pages, range: null, copies, color: false, duplex })!);

const prices: Entry[] = [
  {
    id: "prices",
    title: "Set your print prices",
    words: "rate cost charge rupees page sheet estimate double sided",
    text: "Customers see an estimate before they send. You decide the final price in the job.",
    steps: [
      "Open [[Settings]] and go to **Print prices**.",
      "Type the price of one page and, if it is cheaper, of a sheet printed on both sides. Do this for black and white and for colour.",
      "Take away the tick at [[We print in colour]] or [[We print on both sides]] if you do not offer it.",
      "Tap [[Save]].",
    ],
    rows: [
      ["For example", `One page ${formatMoney(RATES.bw.single!)}, a sheet on both sides ${formatMoney(RATES.bw.double!)}`],
      ["5 pages, one side", `5 pages. **${example(5, false, 1)}**`],
      ["5 pages, both sides", `2 sheets on both sides and 1 page. **${example(5, true, 1)}**`],
      ["The same, 2 copies", `**${example(5, true, 2)}**`],
    ],
    tips: ["If you leave “Both sides” empty, every printed side costs the price of one page.", "Without a price, or when the pages cannot be counted, customers read “The shop will tell you the price.”"],
  },
  {
    id: "no-colour",
    title: "The colour ink is empty",
    words: "color cartridge toner stop offer both sides duplex",
    text: "Take colour away for as long as you cannot print it. Jobs that were already sent do not change.",
    ways: [
      { name: "On a computer", steps: ["Switch off [[Offer colour prints]] on the left. You see it when you have a price for colour."] },
      { name: "On a phone", steps: ["Open [[Settings]] and go to **Print prices**.", "Take away the tick at [[We print in colour]] and tap [[Save]]."] },
    ],
  },
  {
    id: "ready-made",
    title: "Add services from the ready-made list",
    words: "pan aadhaar passport voter ayushman kisan template documents",
    text: "PAN, Aadhaar, passport, voter ID, exam forms, lamination and more, with the papers that customers must bring.",
    steps: ["Open [[Services]] and tap [[Ready-made list]].", "Tick what you offer. Boxes for the money open next to it.", "Type the government fee, if there is one, and your own charge.", "Tap [[Add ticked services]]. They are on your page at once."],
    careful: ["The papers were checked in December 2026. Rules change, so read each list before you rely on it, and look up government fees on the official website."],
  },
  {
    id: "own-service",
    title: "Add a service of your own",
    words: "new custom binding lamination typing",
    steps: ["Open [[Services]] and tap [[New service]].", "Give it a name. Services with the same **Group** stand together on your page.", "Under **What to bring** write one paper on each line.", "Type the charges and tap [[Save service]]."],
    tips: ["Under **Official website** only links that end in .gov.in or .nic.in are shown to customers as official."],
  },
  {
    id: "fees",
    title: "The government fee and your charge",
    words: "price from total ask at the counter",
    text: "Customers always see the two amounts on separate lines, with the total below.",
    list: [
      "If your charge depends on the work, open the service, tick “Your charge can be higher” and tap [[Save service]]. Your page then says “From ₹100”.",
      "A service without any amount says “Ask at the counter”. In your own list it says **Add your charge** in red.",
    ],
  },
  {
    id: "change-service",
    title: "Hide, move, change or delete a service",
    words: "order remove edit arrow pencil bin",
    rows: [
      ["Hide it for a while", "Tap the switch next to it. “Shown” changes to “Hidden”."],
      ["Move it", "Tap the arrows. Customers see the same order."],
      ["Change it", "Tap its name or the pencil."],
      ["Delete it", "Tap the bin, then [[Delete service]]. Jobs that asked for it stay."],
    ],
  },
];

// ---------------------------------------------------------------- jobs

const jobs: Entry[] = [
  {
    id: "list",
    title: "The job list",
    words: "queue screen dashboard overview number slip",
    text: "New jobs appear by themselves, with a sound. The one that has waited longest is on top.",
    picture: {
      name: "list",
      about: "The job list on a phone, with new jobs, one that is printing and one that is ready.",
      marks: [
        "Type a number here and the job opens. A name or a file works too.",
        "The sound for new jobs, on or off.",
        "How many are new, being worked on and ready. Tap one to see only these.",
        "The customer's number. Its colour says how far the job is.",
        "The file and how to print it. Tap it to open the job.",
        "Prints the whole job. New jobs have it when [WeDesk Printer](#ways) is connected and no file needs you.",
        "Stops what is printing.",
      ],
    },
  },
  {
    id: "colours",
    title: "What the colours mean",
    words: "yellow blue green grey pink status state new printing ready done cancelled expired",
    text: "Your list and the customer's phone always have the same colour.",
    colours: true,
  },
  {
    id: "start-to-end",
    title: "One job from start to end",
    words: "how it works process flow workflow",
    steps: [
      "A customer sends files. The job is in your list as **New**.",
      "Print it. With [WeDesk Printer](#ways) you tap [[Print]] in the list. Without it you open the job and tap [[Print]] at the file. The job turns blue, and the customer reads “Printing now”.",
      "When everything is out, tap [[Ready]]. The customer's phone turns green. WeDesk Printer does this for you.",
      "The customer shows the number. Type it, and the job opens.",
      "Give them the papers and tap [[Cash]], [[UPI]] or [[Other]]. The job is finished and leaves the list.",
    ],
  },
  {
    id: "inside",
    title: "Inside a job",
    words: "open view save download file details copies note",
    picture: {
      name: "job",
      about: "An open job on a phone, with its status, a note, a file and the payment.",
      marks: [
        "How far the job is. Tap to change it, and the customer's phone follows.",
        "What the customer wrote.",
        "Prints all files of the job.",
        "What the customer chose. Black means: not just one plain copy.",
        "Looks at the file, or saves it on this device.",
        "Only for you. It saves itself.",
        "The price. Type another one if you like. It saves itself.",
        "Takes the money and finishes the job.",
      ],
    },
    tips: ["At the very bottom you can delete the files, cancel the job, and see what happened when."],
  },
  {
    id: "view",
    title: "Look at a file, or save it",
    words: "open preview download pdf photo see",
    text: "Open the job. Every file has these buttons:",
    rows: [
      ["[[View]]", "Shows the file. On a computer a PDF opens below the button, on a phone in a new tab."],
      ["[[Save]]", "Puts a copy on your phone or computer, for example to change something in it. [Delete that copy yourself](#saved) when the job is done."],
    ],
  },
  {
    id: "find",
    title: "Find a job",
    words: "search number name old earlier",
    text: "Type the 4 digits. The job opens with the last one, without a tap. The next number can be typed straight over it.",
    tips: ["A file name, a service, or a customer's name or phone number works too.", "Finished jobs of the last 30 days are found as well. They stand under “Earlier jobs”."],
  },
  {
    id: "pay",
    title: "Take the money and finish the job",
    words: "payment cash upi price amount bill finish close",
    steps: ["Open the job. The price is at the bottom. “Estimate” is what WeDesk has worked out.", "Type another amount if it should be different.", "Tap [[Cash]], [[UPI]] or, for a card or anything else, [[Other]]. The job is finished."],
    tips: ["Customers pay you directly, as they do now. WeDesk only notes how much and how.", "Somebody pays another day? Tap [[Pays later]]. [How it goes on](#later)"],
  },
  {
    id: "undo",
    title: "You tapped the wrong button",
    words: "mistake undo back reopen restore wrong finished cancelled",
    rows: [
      ["Finished just now", "Tap [[Undo]] at the bottom of the screen. It stays for 12 seconds."],
      ["Finished or cancelled earlier", "Type its number and tap [[Open again]]. It is **Ready** again, and its payment is out of your total."],
      ["Wrong status", "Open the job and tap the right one."],
    ],
    careful: ["Once its files have been deleted, a job can no longer be opened again."],
  },
  {
    id: "cancel",
    title: "Cancel a job",
    words: "reject refuse delete remove",
    steps: ["Open the job and tap [[Cancel this job]] at the bottom.", "Tap [[Cancel the job]]. If it is printing, it stops. The customer sees that it was cancelled."],
  },
  {
    id: "request",
    title: "A customer asks for a service",
    words: "request pan form call whatsapp name phone",
    text: "Such a job has the name of the service instead of files. The customer is told to come to the counter with the documents.",
    list: ["If the customer left a number, tap [[Call]] or [[WhatsApp]].", "Its steps are **New**, **In progress** and **Ready**.", "It stays until you finish it. After 30 days without a change it goes by itself."],
    tips: ["Customers cannot add files to such a request. If you need some, ask them to send a print job as well."],
  },
  {
    id: "notes",
    title: "Notes",
    words: "comment message remark private",
    rows: [
      ["From the customer", "A yellow box in the job. In the list a small speech bubble says that there is one. For a service the note itself stands there."],
      ["Your own", "**Private note** in the job. Only you see it. In [[History]] you can search for it."],
    ],
  },
  {
    id: "two",
    title: "Two people work with the list",
    words: "staff employee helper same time",
    text: "That is fine. A shop has one login, and everybody who works there uses it. If somebody else was faster, you read “This job was already changed on another screen”, and nothing happens twice.",
  },
  {
    id: "keyboard",
    title: "Faster on a computer",
    words: "keys shortcut keyboard",
    rows: [
      ["Any digit", "Starts the search. You do not have to click the box first."],
      ["The key /", "Goes to the search box."],
      ["Esc", "Empties the search, then closes the job."],
    ],
  },
];

// ---------------------------------------------------------------- printing

const printing: Entry[] = [
  {
    id: "ways",
    title: "Three ways to print",
    words: "printer connect setup one press click windows android iphone mac",
    text: "With WeDesk Printer a whole job prints with one press. It is free.",
    rows: [
      ["A Windows 10 or 11 computer", "Install the program. It uses every printer that Windows knows, by cable or by Wi-Fi. [How](#windows)"],
      ["An Android phone and a printer with Wi-Fi", "Install the app. It uses most Wi-Fi printers of the last ten years (AirPrint or Mopria), and it shows you which ones. [How](#android)"],
      ["Something else, such as an iPhone or a Mac", "Install nothing. The print window or the share menu opens, and you finish it there. [How](#by-hand)"],
    ],
    tips: ["One computer or phone does the printing for your shop. You can press Print on every device that is logged in."],
  },
  {
    id: "windows",
    title: "Connect a Windows computer",
    words: "install download program pc laptop setup exe",
    steps: [
      "Go to the computer that your printer works with and log in to WeDesk there.",
      "Open [[Settings]] and tap [[Set it up]], then [[Download for Windows]]. If the browser says that the file is not downloaded often, choose [[Keep]].",
      "Open the file. Windows does not know it yet and shows a blue window. Press [[More info]], then [[Run anyway]].",
      "Say [[Yes]] to install it.",
      "WeDesk opens again with a code. [Compare it and accept](#accept).",
      "[Choose your printers and print a test page](#choose).",
    ],
    tips: ["The program starts with Windows and stays next to the clock. You can close its window.", "A computer that sleeps cannot print. Set Windows so that it stays awake while you are open."],
  },
  {
    id: "android",
    title: "Connect an Android phone",
    words: "install download app apk mobile wifi",
    text: "For shops without a computer. The phone needs Android 8 or newer.",
    steps: [
      "Put the phone and the printer into the same Wi-Fi.",
      "Log in to WeDesk on that phone, open [[Settings]] and tap [[Set it up]], then [[Only a phone]].",
      "Tap [[Download the app]]. If the phone warns about the file, tap [[Download anyway]].",
      "Open the file. Android asks whether your browser may install apps. Allow it, go back one page and tap [[Install]]. If Play Protect does not know the app, tap [[More details]], then [[Install anyway]].",
      "Open WeDesk Printer, tap [[Connect to my shop]] and allow notifications.",
      "WeDesk opens with a code. [Compare it and accept](#accept).",
      "In the app tap [[Let it print all day]] and do what it says there about your phone. Otherwise Android stops it after a while.",
      "[Choose your printers and print a test page](#choose).",
    ],
    tips: ["Leave the phone in the shop, plugged in."],
    careful: ["Do not give customers the password of this Wi-Fi. Somebody who knows how can read what goes to a printer in the same Wi-Fi."],
  },
  {
    id: "accept",
    title: "Accept the computer or phone",
    words: "code compare allow yes no request connect",
    text: "What you accept gets your customers' files. That is why WeDesk asks you first.",
    picture: {
      name: "accept",
      about: "The question whether a computer may print for the shop, with a code of eight letters and digits.",
      marks: ["The name of the computer or phone.", "WeDesk Printer must show the same code.", "The same code: accept it.", "Another code, or you did not open WeDesk Printer yourself: say No."],
    },
    tips: [
      "A code works once, and for 15 minutes.",
      "Is WeDesk Printer on one device and your login on another? Open [[Settings]] there, tap [[Set it up]], type the code at the bottom and tap [[Go on]].",
    ],
  },
  {
    id: "choose",
    title: "Choose the printers and print a test page",
    words: "default printer black white colour duplex test",
    text: "Open [[Settings]] and tap [[Printer settings]].",
    picture: {
      name: "printer",
      about: "The page Printer with a connected computer, two printers and two switches.",
      marks: [
        "The computer or phone that prints. Green means that it answers.",
        "The printer for black and white.",
        "Prints a test page. The thin frame on it must be complete on all four sides.",
        "The printer for colour. If one printer does both, choose it twice.",
        "Small jobs print as soon as they arrive. [More](#auto)",
        "A page with the number before each job. [More](#number-page)",
      ],
    },
  },
  {
    id: "press",
    title: "Print with one press",
    words: "print button in line queue a4 size paper copies",
    text: `Tap [[Print]] in the list, or the large button inside the job. Every file goes to the right printer with the copies, colour, sides and pages that the customer chose. Up to ${MAX_COPIES} copies are possible.`,
    rows: [
      ["In line", "Another job is printing. This one follows by itself, in the order in which you pressed Print."],
      ["Printing 1 of 2", "The first of two files is on its way."],
      ["Ready", "Everything is out. The customer's phone says so."],
      ["A pink line", "The printer needs you. The line says what is wrong. [All reasons](#trouble)"],
    ],
    tips: ["Everything is printed on A4. PDF pages are made to fit. A photo is never made larger than it is.", "For A3, photo paper or another size [print by hand](#by-hand)."],
  },
  {
    id: "stop",
    title: "Stop, or print again",
    words: "cancel printing repeat reprint missing once more only this file",
    rows: [
      ["[[Stop]] in the list, [[Stop printing]] in the job", "What is only waiting does not print. A page that is already in the printer may still come out."],
      ["[[Again]] in the list, [[Print again]] in the job", "After a problem. It prints the files that are missing, each one from its first page."],
      ["[[Print once more]]", "After everything was printed. It prints the whole job again."],
      ["[[Only this]]", "Prints one file of a job."],
    ],
  },
  {
    id: "by-hand",
    title: "Print by hand",
    words: "print window share menu iphone airprint browser dialog ctrl p a3 photo paper size without program",
    text: "Without WeDesk Printer, or when a file needs you: a password, both sides on a printer that cannot turn the paper, or another paper size.",
    ways: [
      {
        name: "On a computer",
        steps: ["Open the job and tap [[Print]] at the file. If WeDesk Printer is connected, the button is [[Print window]].", "Set the copies, colour, sides and pages yourself, as they stand at the file. The print window does not know them.", "Tap [[Ready]] when everything is out."],
      },
      {
        name: "On a phone",
        steps: ["Open the job and tap [[Print]] at the file. If WeDesk Printer is connected, the button is [[Print menu]].", "The share menu opens. On an iPhone choose [[Print]]. On Android choose Print or the app of your printer's maker. If there is none, get that app from the Play Store.", "Set the copies, colour and sides there, and tap [[Ready]] in WeDesk when everything is out."],
      },
    ],
    tips: ["If a button says “The file is ready. Tap to print”, the download took a moment. Tap it once more."],
  },
  {
    id: "auto",
    title: "Print new jobs without a press",
    words: "automatic automatically by itself auto",
    text: "Open [[Settings]], tap [[Printer settings]] and switch on [[Print new jobs without a press]]. A job then prints by itself if all of this is true:",
    list: [
      "You are open. If you have not typed your hours, that is from 7 in the morning until 11 at night.",
      "The customer wrote no note, and no file has a password.",
      `WeDesk could count the pages, and there are at most ${AUTO.pages}, with all copies.`,
      "Your printers can do what the customer chose.",
      `Fewer than ${AUTO.uncollected} printed jobs are waiting to be collected.`,
    ],
    tips: ["All other jobs wait for your press, as always.", "Anybody with your QR code can send pages and not come. That is why there are limits."],
  },
  {
    id: "number-page",
    title: "A page with the number before each job",
    words: "slip separator cover sheet mix up",
    text: "Open [[Settings]], tap [[Printer settings]] and switch on [[Print the number before each job]]. One more page comes out first, with the number in large digits, so that the papers of two customers do not get mixed up.",
  },
  {
    id: "move",
    title: "Change to another computer or phone",
    words: "replace new device switch second",
    text: "Install WeDesk Printer on the new one and accept it. It takes the place of the old one. Your choice of printers stays if the new device knows them by the same names.",
    tips: ["You cannot log in on the new device? Disconnect the old one first. Then the page Printer has a box for the code again."],
  },
  {
    id: "update",
    title: "New versions of WeDesk Printer",
    words: "update upgrade version",
    rows: [
      ["Windows", "Updates itself when nothing is printing."],
      ["Android", "The app says “There is a newer version of this app.” Tap [[Get it]] and install it over the old one."],
    ],
  },
  {
    id: "remove",
    title: "Disconnect or remove WeDesk Printer",
    words: "uninstall delete stop",
    rows: [
      ["In WeDesk", "Open [[Settings]], tap [[Printer settings]] and, at the very bottom, [[Disconnect]] with the name of the device. It stops printing at once."],
      ["On Windows, for a while", "Click WeDesk Printer next to the clock with the right button and choose [[Quit]]. It starts again with Windows, or when you open it."],
      ["On Windows, for good", "Remove it in Windows under Settings, Apps, like every other program."],
      ["On Android", "Tap [[Disconnect this phone]] in the app, then remove the app."],
    ],
  },
];

// ---------------------------------------------------------------- money

const money: Entry[] = [
  {
    id: "day",
    title: "See the total of a day",
    words: "history income sales cash upi earnings report closing drawer",
    text: "Open [[History]].",
    picture: {
      name: "history",
      about: "The page History with the money of a day and the finished jobs.",
      marks: ["Today, yesterday, the last 7 or 30 days, or one day.", "What you received.", "The same by way of payment. Tap one to see only these jobs.", "Finds a number, a file, a customer or your own note.", "Tap a line to open the job."],
    },
    tips: ["Money counts on the day you received it. The cash here should match your drawer."],
  },
  {
    id: "later",
    title: "Somebody pays later",
    words: "credit due unpaid owe udhaar not paid",
    steps: ["Write the name into the private note of the job, for example “pays on Friday”.", "Tap [[Pays later]]. The job is finished and marked as not paid.", "When they come, open [[History]], tap [[30 days]] and then [[Not paid]].", "Open the job and tap [[Cash]], [[UPI]] or [[Other]]."],
    careful: ["Jobs are deleted after 30 days, also those that were never paid."],
  },
  {
    id: "wrong-total",
    title: "The total is not what is in your drawer",
    words: "mismatch difference wrong money sum",
    list: [
      "A job was finished without a price. Open it from [[History]] and type the price. The total changes at once.",
      "Money counts on the day you tapped Cash, not on the day the job came in.",
      "Jobs that somebody pays later stand under “Not paid” and not in the total.",
      "If you opened a job again, its payment was taken out. Tap [[Cash]] once more.",
    ],
  },
  {
    id: "thirty-days",
    title: "How long finished jobs stay",
    words: "accounts export records old",
    text: "For 30 days. Then they are deleted for good. If you need the totals for longer, for example for your tax, write them down or take a screenshot of [[History]] every month. WeDesk cannot export them.",
  },
];

// ---------------------------------------------------------------- files, phone and login

const files: Entry[] = [
  {
    id: "when",
    title: "When files delete themselves",
    words: "delete privacy safe aadhaar expire hours",
    text: "You do not have to think about it. Nobody can bring a deleted file back.",
    rows: [
      ["The job is finished or cancelled", "After 24 hours, or the time you chose: at once, or after 1, 6, 24 or 48 hours."],
      ["The customer does not come", "24 hours after the job came in or you last moved it, or the time you chose: 12 hours, 1, 2 or 3 days. If you were closed, the clock starts when you open."],
      ["The customer or you delete them", "At once."],
      ["Files that were chosen but never sent", "Within about two hours."],
    ],
    tips: ["To change the times, open [[Settings]] and go to **Deleting files**. They count for jobs from then on. Shorter is safer for your customers."],
  },
  {
    id: "delete",
    title: "Delete files earlier",
    words: "remove trash bin now",
    steps: ["Open the job.", "Tap the bin next to a file, or [[Delete all files now]] at the bottom.", "Tap [[Delete file]] or [[Delete files]]."],
    tips: ["The job itself stays, with its number and its price."],
  },
  {
    id: "stays",
    title: "What stays, and for how long",
    words: "data names 30 days accounts",
    text: "The number, the file names, the print settings, the notes and the price stay for 30 days after a job is closed, for your accounts. Then they are deleted too. The whole list is on the [privacy page](/privacy).",
  },
  {
    id: "saved",
    title: "Files that you save yourself",
    words: "download copy computer gallery",
    text: "WeDesk cannot delete a file that you saved on your own phone or computer. So print straight from the job, and if you did save a file, delete it when the job is done.",
  },
  {
    id: "messages",
    title: "Get a message for every new job",
    words: "notification alert push locked phone",
    text: "Your phone tells you about a new job even when it is locked.",
    ways: [
      { name: "Android, or a computer", steps: ["In WeDesk open [[Settings]] and go to **This phone or computer**.", "Switch on [[Message me about every new job]] and tap [[Allow]].", "A first message proves that it works."] },
      { name: "iPhone", steps: ["First [put WeDesk on your home screen](#home-screen). An iPhone allows messages only from there.", "Open WeDesk from there and do the same as above."] },
    ],
    tips: [
      "On a phone your job list asks you once. [[Switch on messages]] there does the same.",
      "Every device has its own switch.",
      "The message shows the number and what it is about, but never the name of a customer or a file. Everybody can read a locked screen.",
    ],
  },
  {
    id: "screen",
    title: "Keep the screen on",
    words: "awake sleep dark lock counter",
    text: "Good for a phone that lies on the counter, plugged in. Open [[Settings]], go to **This phone or computer** and switch on [[Keep the screen on]]. It counts while the job list is open.",
  },
  {
    id: "password",
    title: "Change your password",
    words: "security login",
    steps: ["Open [[Settings]] and go to **Password**.", "Type the old one and the new one. It needs at least 8 characters.", "Tap [[Change password]]. All other devices are logged out."],
  },
  {
    id: "forgot",
    title: "You forgot your password",
    words: "reset email link lost cannot log in",
    steps: ["On the login page tap [[Forgot your password?]].", "Type your email and tap [[Send me a link]].", "Open the link in the email and choose a new password. It works once, for one hour."],
    tips: ["If the page says that it cannot send email yet, [write to us](#contact). We send you a link."],
  },
  {
    id: "email",
    title: "Use another email address",
    words: "change email login address",
    text: "There is no button for this. [Write to us](#contact) from the address you have now, and we change it for you.",
  },
  {
    id: "logins",
    title: "See who is logged in, and log out",
    words: "devices lost phone stolen staff sessions",
    text: "Open [[Settings]] and go to **Logged-in devices**.",
    rows: [
      ["[[Log out here]]", "Only this device."],
      ["[[Log out the other devices]]", "Every device except this one."],
    ],
    tips: ["A phone is lost, or somebody no longer works for you? [Change your password](#password). That logs out all others too.", "A device stays logged in until nobody has used it for 30 days."],
  },
  {
    id: "leave",
    title: "Close your shop for good",
    words: "delete account cancel quit",
    text: "[Write to us](#contact) from the email address you log in with. We delete your shop, its page and its details.",
  },
];

// ---------------------------------------------------------------- when something is wrong

const AGAIN = "WeDesk waits 10 minutes for this. After that the job says “Not printed”, and you tap [[Print again]].";

/** One answer for every message that the printing program can send. */
const notes: Record<PrintNote, Omit<Entry, "id">> = {
  paper: {
    title: "“Out of paper”",
    words: "empty tray",
    why: "The printer says that its tray is empty.",
    steps: ["Put paper in and push the tray all the way in.", "It goes on by itself. If it does not, press the lit button on the printer."],
    tips: [AGAIN],
  },
  offline: {
    title: "The printer itself is “not answering”",
    words: "offline disconnected cable wifi not responding",
    why: "WeDesk Printer is running, but it cannot reach the printer.",
    steps: ["Is the printer switched on? Switch it off and on again.", "Is its cable in, or is it in the same Wi-Fi?", "On a computer: print something from another program. If that does not work either, the problem lies between Windows and the printer."],
    tips: [AGAIN],
  },
  jam: {
    title: "“Paper is stuck”",
    words: "jam jammed",
    why: "A sheet is stuck in the printer.",
    steps: ["Take it out slowly, in the direction in which paper runs.", "Close the printer. It goes on by itself."],
    tips: [AGAIN],
  },
  door: { title: "“Printer is open”", words: "cover lid door", why: "A cover of the printer is not closed.", steps: ["Close it until it clicks. It goes on by itself."], tips: [AGAIN] },
  attention: {
    title: "“Printer needs you”",
    words: "error light toner ink full paused",
    why: "The printer has stopped and does not say why, or says something rare: no toner, a full tray, a question on its screen.",
    steps: ["Look at its lights and its screen, and do what it asks.", "On a computer: is the printer paused in Windows? Let it go on there."],
    tips: [AGAIN],
  },
  stopped: {
    title: "“Stopped”",
    words: "cancelled halfway",
    why: "Somebody tapped Stop, or took the job out of the printer's queue.",
    steps: ["Look which pages came out.", "Tap [[Print again]] to print the missing files from their first page. For some pages only, [print by hand](#by-hand) and type the pages there."],
  },
  restarted: {
    title: "“Interrupted”",
    words: "restart crashed power",
    why: "The computer or phone, or WeDesk Printer on it, was started again while something was printing. Nobody knows how much came out.",
    steps: ["Look what is in the printer's tray.", "If something is missing, tap [[Print again]]."],
  },
  late: {
    title: "“Not printed. WeDesk Printer was off when you pressed Print”",
    words: "late old",
    why: "The computer or phone did not answer for more than 10 minutes. WeDesk does not print such a job later, so that nothing comes out by surprise.",
    steps: ["Make sure that the device [answers again](#no-answer).", "Tap [[Print again]]."],
  },
  no_printer: {
    title: "“The printer is gone”",
    words: "removed missing not found",
    why: "The printer you chose is no longer there. Often it has another name since it was installed again.",
    steps: ["Open [[Settings]] and tap [[Printer settings]].", "Choose a printer that is there, and print the job again."],
  },
  one_side: {
    title: "“This printer prints one side only”",
    words: "duplex double both sides turn",
    why: "The customer wants both sides, and the chosen printer cannot turn the paper by itself.",
    steps: ["Tap [[Print]] at the file. The print window opens.", "Print the odd pages, put the paper back in, and print the even pages. Many printers explain this in their own window."],
    tips: ["You can also ask the customer whether one side is fine."],
  },
  locked: {
    title: "“Needs a password”",
    words: "protected encrypted e-aadhaar aadhaar locked pdf",
    why: "The PDF is protected. Many e-Aadhaar and bank files are.",
    steps: ["Ask the customer for the password.", "Tap [[View]] at the file. A box asks for the password. Type it.", "Print it from that window."],
    careful: ["Never ask customers to write a password into the note. WeDesk does not need it."],
  },
  pages: {
    title: "“More pages than expected”",
    words: "count wrong estimate",
    why: "The file has more pages than the customer's phone counted, so the price would be wrong. Nothing was printed.",
    steps: ["The job now shows the right number of pages. Tell the customer the new price.", "If that is right, tap [[Print again]]."],
  },
  broken: {
    title: "“This file cannot be printed”",
    words: "damaged corrupt",
    why: "The file is damaged, or the customer asked for pages that it does not have.",
    steps: ["Look at the pages the customer chose. Does the file have them?", "Tap [[View]]. If you can see the file there, print it from there.", "Otherwise ask the customer to send it again."],
  },
  error: { title: "“Something went wrong” while printing", words: "failed unknown", why: "The printer or its driver has refused, without a reason.", steps: ["Tap [[Print again]].", "If it happens again, switch the printer off and on.", "Then [print it by hand](#by-hand)."] },
};

const printTrouble: Entry[] = [
  {
    id: "signs",
    title: "How you see that a print has a problem",
    words: "error message pink red mark",
    text: "The job gets a pink line in your list. Tap the job. It says what is wrong.",
    picture: {
      name: "paper",
      about: "An open job that says: out of paper, put paper in, it goes on by itself.",
      marks: ["What is wrong. The line below says what to do.", "Opens the right answer in this help.", "Gives up on it. The next job follows."],
    },
  },
  {
    id: "no-answer",
    title: "The computer or phone that prints is “not answering”",
    words: "offline computer phone disconnected no answer since wake sleep",
    why: "WeDesk has heard nothing from the computer or phone that prints for more than three minutes.",
    ways: [
      {
        name: "A Windows computer",
        steps: [
          "Is it on, awake and online?",
          "Look for WeDesk Printer next to the clock. If it is not there, open it from the Start menu.",
          "If it says “WeDesk cannot be reached”, that computer has no internet.",
        ],
      },
      { name: "An Android phone", steps: ["Open WeDesk Printer on it.", "Is the phone in the shop's Wi-Fi?", "If it happens again and again, [Android stops the app](#stops)."] },
    ],
    tips: ["What you print meanwhile waits for up to 10 minutes."],
  },
  ...(Object.keys(notes) as PrintNote[]).map((id) => ({ id, ...notes[id] })),
  {
    id: "in-line",
    title: "A job stays “In line”",
    words: "waiting stuck queue nothing happens",
    why: "Another job is in front of it, or the computer or phone does not answer.",
    steps: ["Is there a pink message at the top of the list? [Do that first](#no-answer).", "Look for a job with a pink line. Help the printer, or tap [[Stop]] at that job. The next one follows by itself."],
  },
  {
    id: "no-button",
    title: "A job has no Print button in the list",
    words: "missing button",
    why: "One press is not enough for it. Open the job. It says why.",
    list: [
      "WeDesk Printer is [not connected](#ways).",
      "A file needs you: it has a password, or no printer is chosen for it, or the printer cannot do both sides.",
      "It was printed already, or its files are deleted.",
      "It is a service. That has no files.",
    ],
  },
  {
    id: "nothing-found",
    title: "“No printer found yet”",
    words: "search detect address ip missing printer",
    ways: [
      { name: "A Windows computer", steps: ["Add the printer in Windows first, under Printers. It then appears in WeDesk by itself.", "Printers that only make a file, such as Microsoft Print to PDF, are left out."] },
      {
        name: "An Android phone",
        steps: [
          "Is the printer on, and in the same Wi-Fi as the phone? A guest Wi-Fi does not count. Wait half a minute.",
          "Find the address of the printer on its screen, or on the page it prints about its network.",
          "Tap [[Add a printer by its address]] in the app, type it and tap [[Add]].",
        ],
      },
    ],
    tips: ["A printer without Wi-Fi needs a Windows computer."],
  },
  {
    id: "maker",
    title: "“It only understands the app of its maker”",
    words: "foreign unsupported airprint mopria incompatible",
    why: "This printer has Wi-Fi, but it does not speak the language that phones and printers have in common.",
    steps: ["On a phone [print by hand](#by-hand) and choose the app of the printer's maker.", "Or use the printer [with a Windows computer](#windows). That works with every printer."],
  },
  {
    id: "old-code",
    title: "“This code no longer works”",
    words: "expired connect request",
    why: "A code works once, and for 15 minutes.",
    steps: ["Tap [[Connect]] in WeDesk Printer. On a phone it is [[Connect to my shop]].", "WeDesk opens with a new code."],
  },
  {
    id: "no-question",
    title: "WeDesk Printer shows a code, and nothing happens",
    words: "accept browser wait",
    steps: ["Tap [[Open WeDesk again]] in WeDesk Printer and log in there.", "Or open WeDesk where you are logged in, go to [[Settings]], tap [[Set it up]], type the code at the bottom and tap [[Go on]]."],
  },
  {
    id: "windows-warns",
    title: "Windows does not open the program",
    words: "smartscreen blocked virus protected smart app control unknown publisher",
    why: "The program has no paid signature yet, so Windows does not know who made it.",
    steps: [
      "In the blue window press [[More info]], then [[Run anyway]].",
      "Is there no such button? Then this computer opens only programs that Microsoft knows. Some new Windows 11 computers are like this.",
      "Use [an Android phone](#android) instead, or [print by hand](#by-hand) on this computer.",
    ],
    careful: ["Download the program only from your page Printer in WeDesk, never from anywhere else."],
  },
  {
    id: "android-warns",
    title: "The phone does not install the app",
    words: "unknown sources play protect blocked apk",
    why: "The app does not come from the Play Store, so Android asks more questions.",
    steps: ["“Not allowed to install unknown apps”: open the settings it offers, allow your browser, and go back.", "Play Protect: tap [[More details]], then [[Install anyway]].", "The phone needs Android 8 or newer."],
    careful: ["Download the app only from your page Printer in WeDesk, never from anywhere else."],
  },
  {
    id: "stops",
    title: "The phone stops printing after a while",
    words: "battery background killed sleep xiaomi redmi vivo oppo realme oneplus samsung huawei tecno infinix autostart",
    why: "Android ends apps to save power. Each maker has its own switch for that.",
    steps: ["Open WeDesk Printer and tap [[Let it print all day]].", "If it has a button [[Open the settings of this app]], tap it. Allow notifications there, and set what stands below for your phone."],
    rows: [
      ["Xiaomi, Redmi, Poco", "Switch on Autostart. Set Battery saver to No restrictions."],
      ["Vivo, iQOO", "Allow Autostart, and high power use in the background."],
      ["Oppo, Realme, OnePlus", "Allow Auto launch and background activity, under Battery usage."],
      ["Samsung", "Set Battery to Unrestricted."],
      ["Huawei, Honor", "Set App launch to Manage manually, with all three switches on."],
      ["Tecno, Infinix, Itel", "Allow Auto-start in Phone Master."],
    ],
  },
  {
    id: "wrong-printer",
    title: "The paper comes out of the wrong printer",
    words: "other printer swapped",
    steps: ["Open [[Settings]] and tap [[Printer settings]].", "Choose the right printer for black and white and for colour, and print a test page on each."],
  },
  {
    id: "grey",
    title: "Colour comes out grey",
    words: "color black and white faded",
    steps: ["Look at the file in the job. Did the customer choose **Colour**?", "Print a test page for colour. It has eight coloured squares.", "If they are grey too, look at the ink and at the printer's own settings."],
  },
  {
    id: "size",
    title: "The size is wrong, or an edge is missing",
    words: "small cut off margin a4 a3 photo passport scale fit",
    why: "With one press everything goes on A4.",
    steps: ["Is there A4 paper in the printer? Print a test page. Its frame must be complete on all four sides.", "For another size [print by hand](#by-hand) and choose the paper and the size there."],
  },
  { id: "auto-not", title: "New jobs do not print by themselves", words: "automatic auto", steps: ["Compare the job with [the list of what must be true](#auto).", "Everything else waits for your press."] },
  {
    id: "no-window",
    title: "The print window does not open",
    words: "firefox popup dialog",
    steps: ["Wait a moment. A large file takes time.", "In Firefox a PDF opens in a new tab instead. Print it there with Ctrl and P.", "If nothing opens at all, allow pop-up windows for WeDesk in the settings of your browser."],
  },
];

const jobTrouble: Entry[] = [
  {
    id: "connection",
    title: "“No connection. This list may be old.”",
    words: "internet offline network",
    why: "This device has no internet, or WeDesk does not answer.",
    steps: ["Open another website. If it does not open either, it is your internet.", "Otherwise wait a minute. The list goes on by itself.", "If it stays like this, [write to us](#contact)."],
  },
  {
    id: "missing",
    title: "A customer has sent files, but there is no job",
    words: "not in the list lost where",
    steps: [
      "Look at the customer's phone. Is there a number with 4 digits? If not, the files are chosen but not sent. They have to tap [[Send]].",
      "Is your name at the top of their page? If not, they scanned another shop's code.",
      "Type their number into your list.",
      "Is there a pink message about the connection at the top of your list? [Do that first](#connection).",
    ],
  },
  {
    id: "quiet",
    title: "No sound when a job arrives",
    words: "bell mute silent ring volume",
    steps: [
      "Is the bell at the top of the list crossed out? Tap it.",
      "Tap anywhere on the page once. Browsers keep the sound off until you do. An iPhone wants it again after every lock.",
      "Is the device loud enough, and not set to silent?",
      "The sound needs the open list. For a phone in your pocket [switch on messages](#messages).",
    ],
  },
  {
    id: "no-messages",
    title: "No messages on the phone, or they come late",
    words: "notification push blocked delay",
    ways: [
      { name: "None at all", steps: ["Open [[Settings]] and go to **This phone or computer**. Is [[Message me about every new job]] on?", "“Your browser blocks messages”: allow notifications for this site in the browser's settings. Then switch it on again.", "On an iPhone they work only [from the home screen](#home-screen)."] },
      { name: "Too late", steps: ["In the phone's battery settings allow your browser to run in the background."] },
    ],
  },
  {
    id: "finished-but",
    title: "“4821 is finished, but: Not printed”",
    words: "pink message paid",
    why: "You took the money while the job was still printing, and then the printer had a problem.",
    steps: ["Tap the message. The job opens.", "Tap [[Print again]].", "The cross puts the message away."],
  },
  {
    id: "other-screen",
    title: "“This job was already changed on another screen”",
    words: "conflict",
    why: "Somebody else, or you on another device, was faster. Nothing happened twice.",
    steps: ["Look at the status that the job has now, and go on from there."],
  },
  {
    id: "not-saved",
    title: "“… was not saved”, “… was not sent” or “That did not go through”",
    words: "error internet",
    why: "The internet was gone at that moment.",
    steps: ["Check the connection.", "Do the same again. Nothing was done halfway."],
  },
  {
    id: "gone",
    title: "The files of a job are gone",
    words: "deleted this file has been deleted expired",
    why: "Their time was over, or the customer or somebody in the shop deleted them. The list at the bottom of the job says which.",
    steps: ["Ask the customer to send them again. Nobody can bring them back.", "If it happens too early, choose longer times. [How](#when)"],
  },
  {
    id: "no-view",
    title: "“The file could not be opened”",
    words: "view preview pdf",
    why: "The connection was too weak, or the file is deleted.",
    steps: ["Check the connection and tap [[View]] again.", "On a phone the file opens in a new tab. If none opens, allow pop-up windows for WeDesk."],
  },
];

const pageTrouble: Entry[] = [
  { id: "not-taking", title: "Customers read “Not taking new jobs right now”", words: "paused closed", why: "Your shop is paused.", steps: ["Tap the switch at the top. “Paused” changes to “Open”. On a computer it is [[Take new jobs]] on the left."] },
  {
    id: "closed-now",
    title: "Your page says “Closed now”, but you are open",
    words: "hours time wrong",
    why: "Your page goes by the hours in your settings.",
    steps: ["Open [[Settings]], go to **Opening hours**, correct the day and tap [[Save]].", "Customers can send files in both cases."],
  },
  {
    id: "no-choice",
    title: "Customers cannot choose colour or both sides",
    words: "color duplex missing option",
    steps: ["Open [[Settings]] and go to **Print prices**.", "Set the ticks at [[We print in colour]] and [[We print on both sides]] and tap [[Save]].", "A file with one page has no choice of sides."],
  },
  {
    id: "no-price",
    title: "Customers see no price",
    words: "estimate missing shop will tell you",
    why: "You have no price for this kind of print, or the pages could not be counted. That is so with a PDF that has a password.",
    steps: ["[Set your prices](#prices) for black and white and for colour.", "In the job you can always type the price yourself."],
  },
  {
    id: "full",
    title: "Customers read “The shop cannot take more files right now”",
    words: "storage space limit quota",
    why: "The files that wait in your shop fill the space that one shop has, or WeDesk as a whole is full.",
    steps: ["Finish the jobs that are done.", "Open old ones and tap [[Delete all files now]].", "Choose shorter times for deleting. [How](#when)", "If your list is short and it still happens, [write to us](#contact)."],
  },
  {
    id: "scan",
    title: "The code does not open your page",
    words: "qr camera scanner page is not here",
    steps: ["Go closer, and look for light that shines on the paper.", "Try the phone's own camera, or Google Lens.", "Type the address that stands at the bottom of the poster.", "“This page is not here”: the address is wrong. Print the poster again from [[QR code]]."],
  },
  { id: "no-logo", title: "The logo is not accepted", words: "picture image large", steps: ["Take a JPG or PNG picture.", "“This picture is too large”: take a simpler one, with fewer details."] },
];

const loginTrouble: Entry[] = [
  {
    id: "no-match",
    title: "“That email and password do not match”",
    words: "cannot log in login wrong",
    steps: ["Tap [[Show]] to see the password you typed.", "Is it the email you opened the shop with?", "[Choose a new password](#forgot)."],
  },
  { id: "tries", title: "“Too many tries. Wait 15 minutes”", words: "blocked locked out", why: "Somebody typed wrong passwords too often. This protects your shop.", steps: ["Wait 15 minutes. Trying earlier does not help.", "Then type slowly, or [choose a new password](#forgot)."] },
  {
    id: "taken",
    title: "“This email already has a shop” or “Another shop already uses this link”",
    words: "register second branch",
    steps: ["One email belongs to one shop. [Log in](/login) instead, or take another email for a second shop.", "If the link is taken, add your area, for example your-shop-market-road."],
  },
  {
    id: "logged-out",
    title: "You are suddenly logged out",
    words: "session signed out",
    why: "The password was changed, somebody logged out the other devices, or this device was not used for 30 days.",
    steps: ["Log in again.", "If nobody in your shop did this, [change your password](#password)."],
  },
  { id: "old-link", title: "“This link has expired or was already used”", words: "reset password email", why: "A link for a new password works once, for one hour.", steps: ["Ask for a new one with [[Forgot your password?]] on the login page."] },
  {
    id: "went-wrong",
    title: "“Something went wrong”, or a page stays empty",
    words: "error crash white blank bug",
    steps: ["Tap [[Try again]], or load the page again.", "If it happens again, [write to us](#contact)."],
  },
];

const customerTrouble: Entry[] = [
  {
    id: "c-choose",
    title: "“I cannot choose a file”",
    words: "customer paytm phonepe instagram facebook browser",
    why: "Your page was opened inside another app, such as a payment app. Many of these cannot choose files.",
    steps: ["On Android tap [[Open in Chrome]] at the top of the page.", "Or scan the code with the phone's own camera."],
  },
  {
    id: "c-whatsapp",
    title: "“My file is in WhatsApp or DigiLocker”",
    words: "customer download save",
    steps: ["Open the file there and save or download it to the phone.", "Go back to your page, tap [[Choose files]] and look under Recent or Downloads."],
  },
  {
    id: "c-big",
    title: "“My files are too large”, or “too many”",
    words: `customer ${MAX_FILE_BYTES / MB} mb limit size`,
    why: `One file may have ${MAX_FILE_BYTES / MB} MB. One job may have ${MAX_FILES} files and ${MAX_JOB_BYTES / MB} MB together.`,
    steps: ["Send the files in two jobs.", "Take a photo instead of a large scan, or send only the pages that are needed."],
  },
  {
    id: "c-type",
    title: "“It is not a PDF, JPG or PNG file”",
    words: "customer word docx excel heic format",
    why: "WeDesk takes only these three kinds. They look the same on every phone and computer.",
    steps: ["Open the file and save it as PDF. In Word this is under Save as, or Share.", "If the file is in a cloud, download it to the phone first."],
  },
  {
    id: "c-upload",
    title: "“Upload stopped”, or it takes very long",
    words: "customer slow internet no internet trying again",
    why: "The customer's internet is weak. WeDesk keeps trying for about a minute and a half and loses nothing.",
    steps: ["Keep the page open and go to where the signal is better.", "Tap [[Try again]] at the file.", "“These files waited too long”: after an hour they have to be chosen again."],
  },
  {
    id: "c-number",
    title: "“I lost my number”",
    words: "customer forgot digits screenshot",
    steps: ["Let them scan your code again with the same phone, the same way as the first time. Their numbers stand at the top.", "Otherwise look for the file name or the time in your list."],
  },
  {
    id: "c-none",
    title: "“No job with this number now”",
    words: "customer check track",
    why: "The digits are wrong, it is another shop's page, or the job is over and its files are deleted.",
    steps: ["Type the number into your own list. It also finds jobs of the last 30 days."],
  },
  {
    id: "c-delete",
    title: "“Please delete my file”",
    words: "customer aadhaar privacy safe",
    steps: ["Customers can do it themselves: [[Delete my files]], on the page with their number.", "Or you do it in the job with [[Delete all files now]].", "Otherwise the files delete themselves. [When](#when)"],
  },
  {
    id: "c-wrong",
    title: "“I sent the wrong file”",
    words: "customer mistake change replace remove cancel",
    steps: [
      "Before they tap [[Send]]: the cross next to a file takes it away.",
      "Afterwards: [[Delete my files]] on the page with their number. If you have not started, the job is cancelled. Then they send the right file.",
    ],
  },
  {
    id: "c-pages",
    title: "“Write the pages like this: 1-3, 5”",
    words: "customer range some pages",
    steps: ["1-3 means from page 1 to page 3. A comma stands between the parts.", "Only one file can have its own pages, or each file with “Different settings for each file”."],
  },
  {
    id: "c-help",
    title: "Customers can read help in their own language",
    words: "customer hindi bengali guide",
    text: "Your page has a short help of its own in English, Hindi and Bengali. The link is at the very bottom of the page.",
  },
  {
    id: "c-no-phone",
    title: "A customer has no smartphone, or no internet",
    words: "customer pen drive usb old",
    text: "Open your own page on your phone or computer and send the file for them. Then the job is in your list and in your total like all others.",
  },
];

export const CHAPTERS: Chapter[] = [
  { id: "start", title: "Start here", about: "From an empty shop to the first job.", board: "yellow", icon: "next", groups: [{ entries: start }] },
  { id: "page", title: "Your page and QR code", about: "What customers see, and the poster that brings them there.", board: "orange", icon: "qr", groups: [{ entries: page }] },
  { id: "prices-and-services", title: "Prices and services", about: "What a page costs, and what else you offer.", board: "green", icon: "tag", groups: [{ entries: prices }] },
  { id: "jobs", title: "Jobs", about: "Your list, from the first sound to the money.", board: "blue", icon: "list", groups: [{ entries: jobs }] },
  { id: "printing", title: "Printing", about: "One press for the whole job, or by hand.", board: "black", icon: "print", groups: [{ entries: printing }] },
  { id: "money", title: "Money", about: "The total of the day, and who still has to pay.", board: "teal", icon: "history", groups: [{ entries: money }] },
  { id: "files", title: "Files, phone and login", about: "What is deleted when, messages, and your password.", board: "maroon", icon: "lock", groups: [{ entries: files }] },
  {
    id: "trouble",
    title: "Something is wrong",
    about: "Every message, why it comes, and what to do.",
    board: "red",
    icon: "warn",
    groups: [
      { name: "Printing", entries: printTrouble },
      { name: "The job list", entries: jobTrouble },
      { name: "Your page", entries: pageTrouble },
      { name: "Your login", entries: loginTrouble },
      { name: "A customer says", entries: customerTrouble },
    ],
  },
];
