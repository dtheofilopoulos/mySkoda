// A printable report shown inside the app (see ReportViewer.vue).
import { reactive } from "vue";
export const R = reactive({ html: "", title: "", file: "" });
/** Show a report. Its own "print as soon as it opens" script is removed: printing is a button. */
export function openReport(html, title, file) {
  // on a phone screen: fit the width, and let a wide table scroll sideways instead of being cut off (printing is unchanged)
  const fit = `<meta name="viewport" content="width=device-width, initial-scale=1"><style>@media screen { body { margin: 16px !important; } table { display: block; overflow-x: auto; } td, th { white-space: nowrap; } }</style>`;
  R.html = String(html).replace(/<script>onload=\(\)=>print\(\)<\/script>/, "").replace(/<meta charset="utf-8">/, (m) => m + fit); R.title = title; R.file = file;
}
export function closeReport() { R.html = ""; }
