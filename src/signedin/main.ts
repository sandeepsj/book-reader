// The page Google's sign-in window comes back to. It hands Google's answer (the part of the address after
// "#") to the page that asked, wipes it from the address, and closes. Nothing is stored and nothing is sent
// anywhere else.
import "../theme/fonts.ts";
import { announceReturn } from "../lib/drive.ts";

const fragment = location.hash.slice(1);
history.replaceState(null, "", location.pathname);
if (fragment) announceReturn(fragment);
window.close();
// still here: the browser did not let the window close itself
setTimeout(() => {
  document.getElementById("line")!.textContent = fragment ? "You are signed in." : "Nothing to do here.";
  document.getElementById("sub")!.textContent = "You can close this window and go back to the page you were on.";
}, 600);
