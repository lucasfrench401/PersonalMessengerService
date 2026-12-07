const root = document.documentElement;
const form = document.querySelector("#font-settings");

root.dataset.fontFamily = localStorage.getItem("messengerFontFamily") || "sans";
root.dataset.fontSize = localStorage.getItem("messengerFontSize") || "standard";

if (form) {
  const family = document.querySelector("#font-family");
  const size = document.querySelector("#font-size");
  const status = document.querySelector("#font-status");

  family.value = root.dataset.fontFamily;
  size.value = root.dataset.fontSize;

  form.addEventListener("submit", (event) => {
    event.preventDefault();

    localStorage.setItem("messengerFontFamily", family.value);
    localStorage.setItem("messengerFontSize", size.value);

    root.dataset.fontFamily = family.value;
    root.dataset.fontSize = size.value;
    status.textContent = "Font settings saved.";
  });
}