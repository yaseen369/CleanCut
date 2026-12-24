// Help, FAQ, About, Contact, Privacy and Terms pages.
// Every text here is written by us: no user input goes into these strings.
(function () {
  const REPO = "https://github.com/yaseen369/CleanCut";
  const PORTFOLIO = "https://yaseen369.github.io";
  const EMAIL = "yassin.freelance.eng@gmail.com";
  const WHATSAPP = "905488665458"; // international form, no + or spaces, as wa.me wants it
  const ext = (href, text) => `<a href="${href}" target="_blank" rel="noopener noreferrer">${text}</a>`;

  globalThis.CLEANCUT_INFO = {
    REPO,
    EMAIL,
    WHATSAPP,
    send: { email: "Open email", whatsapp: "Open WhatsApp" },
    topic: { Problem: "A problem", Complaint: "A complaint", Idea: "An idea", Question: "A question" },
    tabs: { help: "Help", faq: "FAQ", about: "About", contact: "Contact", privacy: "Privacy", terms: "Terms" },
    help: `
      <h1>How to use CleanCut</h1>
      <p class="info-lead">Four steps from a video with swearing to a clean copy.</p>
      <ol class="info-steps">
        <li><b>Choose a video.</b> Press "Choose a video", or drop a video file anywhere on the page. The first time, CleanCut downloads its speech model (about 150&nbsp;MB). After that it starts right away.</li>
        <li><b>Let it listen.</b> CleanCut writes out what is said and covers the swear words it finds. It listens again at two other speeds in the background, and asks you about the few words it isn't sure of.</li>
        <li><b>Check the transcript.</b> Click any word to cover it. Click a covered word to hear it, change its timing or leave it in. "Censor here" covers the moment the video is at. Choose Beep or Mute, and Original to hear the real sound.</li>
        <li><b>Save.</b> Press "Save clean video" to get an MP4 or WebM copy with the words covered.</li>
      </ol>
      <h2>Good to know</h2>
      <ul class="info-list">
        <li>"Word list" lets you add or remove the words CleanCut looks for.</li>
        <li>Press the Space bar to play and pause.</li>
        <li>"← CleanCut" takes you to the start page without losing your work. "Back to" your video brings you back.</li>
        <li>CleanCut understands English speech only.</li>
      </ul>`,
    faq: `
      <h1>Questions people ask</h1>
      <details open><summary>Is CleanCut free?</summary><p>Yes. There's no sign-up and no payment.</p></details>
      <details><summary>Is my video uploaded anywhere?</summary><p>No. CleanCut listens, covers and saves inside your browser, so your video never leaves your device.</p></details>
      <details><summary>Why is there a 150&nbsp;MB download?</summary><p>That's the speech model that turns the sound into words. It downloads once and is kept in your browser, so later videos start right away.</p></details>
      <details><summary>Which languages does it understand?</summary><p>English only for now.</p></details>
      <details><summary>Which videos can I open?</summary><p>Any video your browser can play, such as MP4, WebM or MOV. The clean copy is saved as MP4 or WebM.</p></details>
      <details><summary>It missed a word, or covered the wrong one. What can I do?</summary><p>Click the word in the transcript to cover it, or click a covered word to leave it in. "Censor here" covers any moment by hand, and "Word list" lets you add your own words.</p></details>
      <details><summary>Does it work on my phone?</summary><p>Yes, in a modern browser. Long videos take more time on a phone than on a computer.</p></details>
      <details><summary>I went back to the start page. Is my work lost?</summary><p>No. Press the "Back to" button with your video's name to carry on where you were.</p></details>`,
    about: `
      <h1>About CleanCut</h1>
      <p class="info-lead">A free web app that bleeps the swearing out of a video.</p>
      <p>CleanCut finds the swear words in a video, covers them with a beep or silence, and gives you a clean copy. Everything happens in your browser, so there's no upload, no account and no waiting for a server.</p>
      <h2>Who made it</h2>
      <p>CleanCut was built by Yaseen Abdelrhman, a software engineer, during his training at the Near East University IT Center. ${ext(PORTFOLIO, "See his portfolio and other projects")}.</p>
      <h2>How it's built</h2>
      <p>The NVIDIA Parakeet speech model runs in your browser with ONNX Runtime, and the video is saved with WebCodecs. The code is open on ${ext(REPO, "GitHub")}.</p>`,
    contact: `
      <h1>Contact and feedback</h1>
      <p class="info-lead">Found a problem, have a complaint, or an idea to make CleanCut better? We read every message.</p>
      <h2>Write to us</h2>
      <p>Email <a href="mailto:${EMAIL}">${EMAIL}</a> or message us on WhatsApp at ${ext("https://wa.me/" + WHATSAPP, "+90 548 866 5458")}. Both are private, so they suit a complaint or anything personal.</p>
      <h2>Or use this form</h2>
      <form class="info-form" id="feedbackForm">
        <fieldset class="send-via">
          <legend>Send it by</legend>
          <label><input type="radio" name="fbVia" value="email" checked> Email</label>
          <label><input type="radio" name="fbVia" value="whatsapp"> WhatsApp</label>
        </fieldset>
        <label for="fbType">What is it about?</label>
        <select id="fbType">
          <option value="Problem">Something doesn't work</option>
          <option value="Complaint">A complaint</option>
          <option value="Idea">An idea or a request</option>
          <option value="Question">A question</option>
        </select>
        <label for="fbText">Your message</label>
        <textarea id="fbText" rows="5" maxlength="3000" placeholder="Tell us what happened, or what you'd like."></textarea>
        <p class="info-note">This opens your email app or WhatsApp with your message ready, and you press send there. Nothing goes through CleanCut.</p>
        <p class="info-error" id="fbErr" role="alert" hidden>Please write a few words first.</p>
        <button type="submit" class="button primary" id="fbSend">Open email</button>
      </form>`,
    privacy: `
      <h1>Your privacy</h1>
      <p class="info-lead">CleanCut has no server, no accounts, no ads and no tracking.</p>
      <h2>Your video stays on your device</h2>
      <p>Opening, listening, covering and saving all happen inside your browser. Your video and its transcript are never uploaded.</p>
      <h2>What your browser keeps</h2>
      <ul class="info-list">
        <li><b>The speech model</b> (about 150&nbsp;MB), downloaded once from this site so later videos start right away.</li>
        <li><b>Your word list</b>, if you change it.</li>
      </ul>
      <h2>Who else is involved</h2>
      <p>CleanCut is hosted on GitHub Pages. Like any website host, GitHub can see your IP address and which files are loaded. Its privacy statement applies to that.</p>
      <p>When you contact us by email or WhatsApp, your message goes from your own email or WhatsApp account, and that service's own privacy rules apply. We use it only to answer you.</p>
      <h2>Delete what CleanCut saved</h2>
      <p>This removes the speech model and your word list from this browser. The model downloads again next time you open a video.</p>
      <button type="button" class="button" id="wipeButton">Delete saved data</button>
      <p class="info-note">Last updated 24 December 2026.</p>`,
    terms: `
      <h1>Terms of use</h1>
      <p class="info-lead">Short and plain. By using CleanCut you agree to these.</p>
      <ul class="info-list">
        <li><b>Free, as it is.</b> CleanCut is a free project by Yaseen Abdelrhman, offered as it is, without any promise that it will always work or be available.</li>
        <li><b>Check before you share.</b> CleanCut can miss a word or cover the wrong one. Watch the clean copy before you post it. You're responsible for the videos you open and share.</li>
        <li><b>Your videos, your rights.</b> Only use videos you have the right to edit.</li>
        <li><b>Changes.</b> We may change or stop CleanCut, and update these terms. The date below shows the latest version.</li>
      </ul>
      <p class="info-note">Last updated 24 December 2026.</p>`,
  };
})();
