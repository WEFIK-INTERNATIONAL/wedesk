# One-click printing: design

Approved by the owner of the product on 30 December 2026: "build it inside the same git repo and push, and shop owner request to install or accept."

## Why

At a busy counter the shop opens a job, presses Print, waits for the browser's print window, sets copies, colour, sides and pages by hand, prints, and later presses Ready. For every file. The customer already chose all of this on the phone. A website is not allowed to print by itself, so a small program has to run on the computer the printer is connected to.

## What the shop sees

1. **A request to install.** The job list shows a card: print with one click. It leads to the Printer page with a download button. The program itself asks once more before it installs.
2. **A request to accept.** The program opens the Printer page in the browser. It shows the computer's name and a code that must match the code in the program's window. Nothing is sent to that computer until the owner presses Accept.
3. **Printers.** The owner chooses one printer for black and white and one for colour, or the same for both, and can print a test page.
4. **One click.** Every waiting job has a Print button in the list. It prints the whole job on the right printers with the customer's copies, colour, sides and pages, in the order the buttons were pressed. Works from a phone too, because the press goes to our server and not to the printer.
5. **The status moves by itself**: New, Printing, Ready. If the paper runs out or the printer is off, the job says so. It goes on by itself when that is fixed, and is given up after ten minutes. It can be stopped, and printed again.
6. **Two switches**, both off at first: print new jobs without a click (never a job with a note, a password, an unknown page count or more than 20 pages, and only while the shop is open), and print a slip with the job number before each job.

Without the program everything stays as it is today: print window on a computer, share menu on a phone.

## Goals and limits

- Windows 10 and 11, no administrator rights, nothing else to install.
- Free: no paid service. One new optional setting (`SUPABASE_PUBLISHABLE_KEY`).
- One computer or phone per shop. A computer can use any printer Windows knows, also one on the network.
- Not part of this: Mac, Linux, iPhones (Apple allows such an app only in its store and with a paid account), turning paper over by hand on printers that print one side only. Such a job is printed through the browser's print window as today. Lamination and cutting machines have no connection.
- What would make it a failure: a page printed with parts missing, a job printed twice without being asked, the papers of one customer on the wrong printer in the wrong colour, one odd file that stops the whole shop, or a stranger's computer receiving customers' files.

## Ways that were considered

| Way | Why not |
| --- | --- |
| Chrome with `--kiosk-printing` | One printer only, not officially supported, colour cannot be chosen for each job. |
| PrintNode, QZ Tray | From about 9 dollars a month, or a certificate to buy. Files pass through another company. |
| Own program, pages drawn by WebView2 (Edge) | An open fault prints blank pages, and there is no way to know when a PDF is ready (WebView2Feedback 5577). |
| Own program, pages drawn by Windows' own PDF component | Microsoft confirms that parts of a page can be missing. |
| **Own program, pages drawn by PDFium** | Chosen. The engine of Chrome. |

## How it works

```
phone or PC            our server                       shop's computer
press Print  ------->  file is "waiting"
                       "look now" ----Supabase---->     WeDesk Printer asks for work
                       hands out one file  <-------     downloads it, draws it, prints it
job is "Ready"  <----  all files done      <-------     reports done, or what is wrong
```

- The program asks our server for work with its own key. No port is open on the computer, and the server can only answer.
- To be fast without asking all the time, it listens to one channel of Supabase Realtime with an unguessable name. The message is empty. Measured: about half a second. It also asks once a minute, and every few seconds if Realtime is not available.

### Server

- Table `computers`: name, hash of the key, code, printers, the chosen two, the two switches, last seen, test page. `shop_id` is empty until accepted and unique, so a shop has one computer.
- `files` gets `print_state` (waiting, printing, stopping, done, failed), `print_note`, `print_at`.
- `POST /api/printer/hello` introduces a computer. `POST /api/printer` reports and asks for work. `GET /api/printer/files/[id]` gives the bytes, only of a file that is being printed. `DELETE /api/printer` says goodbye.
- A file is handed out once. A computer that restarts in the middle does not print again by itself: the job says "look what came out".
- A press older than ten minutes is not printed when the computer comes back.
- Rules about what can be printed where live in one place that server and screen share.

### Program (`printer/`)

- C# for .NET Framework 4.8, which is part of Windows. One exe, about 4 MB, unsigned for now.
- `WeDesk Printer.exe`: window, icon next to the clock, talks to the server, sends pages to the printer, follows the print job.
- `render.exe` (inside it): draws a page with PDFium. A separate process with low rights, one for each file, that may not start other programs and is ended when it takes too long. It returns only picture data.
- Pages are drawn at the printer's own resolution, up to 600 dots per inch, without grey edges. White parts are left out and pure black and white is sent as such, so print jobs stay small.
- A page is fitted to A4 and turned when it lies on its side, like Chrome does today.
- Files are never written to the disk by the program. Windows keeps its own print queue while it prints.
- It installs for one Windows user, starts with Windows, appears under installed apps, and keeps itself up to date from our site.

### Where the exe comes from

GitHub builds and tests it on Windows from the source in this repository. The finished file is kept in `public/`, so the site and the program always fit together and the download does not depend on GitHub. A test fails when the file and its source no longer belong together.

## Shops without a computer

Asked for by the owner on the same day: "some shop connects and use their phone for print instead pc, so make sure we solve seemlessly everyone's issues".

A web page on a phone cannot reach a printer, it can only open the phone's print menu. So there is an Android app, **WeDesk Printer**, that does what the Windows program does and speaks to the site in the same way (`system: "android"` in hello). The dashboard, the Print button, stop, trouble and automatic printing are the same. The phone that presses Print can be the phone that prints.

- It prints straight to a printer in the shop's Wi-Fi with IPP, the language behind AirPrint and Mopria, which Wi-Fi printers of the last ten years speak. No print menu, no app of the printer's maker. Pages go as PWG Raster or Apple Raster (URF).
- It finds printers by itself (mDNS). A printer that hides can be added by its address.
- Android's own PDF component leaves out signature stamps and filled-in fields on Android 8 to 14, so the app draws with PDFium too, in a process without any rights (`isolatedProcess`).
- It stays awake as a foreground service of the kind `connectedDevice`, starts after a restart, and asks to be left out of battery saving. When Android ends it for want of memory and does not bring it back, which happens mostly while another app is being opened, an exact alarm does within a minute. Some makers (Xiaomi, Vivo, Oppo, Realme) stop such apps anyway until their own switch is set. The app says which one, and the dashboard has a button that opens it again.
- Plain Java and one C file, no libraries besides PDFium, built with the SDK's own tools. `core/` has no Android in it and is tested on any computer against CUPS' pretend printer.
- Handed out from our site. Android asks before it installs an app that is not from the Play Store. From 2027 Google wants to know every developer by name, also in India.
- Updates: the app says that there is a new version. Android only accepts one that is signed with the same key, so the key must never be lost. It is not in this repository.
- iPhones, and printers without Wi-Fi: the share menu, as before, but for all files of a job at once.

## Safety

- The key is stored as a hash on the server and encrypted by Windows on the computer.
- A new computer can do nothing until an owner who is logged in accepts it. The code has 40 bits, works for 15 minutes and once.
- Accepting a new computer, disconnecting, or removing the program ends the old key at once.
- `SUPABASE_PUBLISHABLE_KEY` reaches the shop's computer, so the server refuses to use a secret key there.

## Tests

- Rules, order, double clicks, two shops, stop, restart, late, automatic printing: on the built-in Postgres.
- The Android app: its core against CUPS' `ippeveprinter` and the real server code, the whole app in an emulator on GitHub.
- On GitHub's Windows computers: the program against the real server, with pretend printers, looking at what arrives: pages, copies, sides, colour, position.
- Screens at 320, 360 and 390 pixels, sideways, and in Safari's engine.
- Not possible here: a real printer. That is the owner's part.
