import { initFirebase, MODEL_NAME } from "./firebase";
import { formatResult, type CallResult } from "./format";

const out = document.querySelector<HTMLPreElement>("#out")!;
const button = document.querySelector<HTMLButtonElement>("#call")!;
document.querySelector("#model")!.textContent = MODEL_NAME;

let model: ReturnType<typeof initFirebase> | undefined;
try {
  model = initFirebase();
} catch (error) {
  out.textContent = formatResult({ ok: false, error });
  button.disabled = true;
}

button.addEventListener("click", async () => {
  if (!model) return;
  button.disabled = true;
  out.textContent = "Calling…";
  let result: CallResult;
  try {
    const res = await model.generateContent("Reply with the single word: ready");
    result = { ok: true, text: res.response.text().trim() };
  } catch (error) {
    result = { ok: false, error };
  }
  out.textContent = formatResult(result);
  console.log("[p01]", out.textContent);
  button.disabled = false;
});
