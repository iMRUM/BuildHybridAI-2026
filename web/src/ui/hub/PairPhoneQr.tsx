import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { mintSignInCode } from "../../auth/signInCode";
import { useSignInCode, withSignInCode, type MintSignInCode } from "./useSignInCode";

type Props = {
  url: string;
  toDataUrl?: (text: string) => Promise<string>;
  /** P54: mints the one-time sign-in code the QR carries; null for none. */
  mintCode?: MintSignInCode | null;
};

const defaultToDataUrl = (text: string) => QRCode.toDataURL(text, { margin: 1, width: 240 });

/**
 * The QR code and link a phone opens to become a camera. It carries a one-time sign-in code
 * (P54), so a phone whose Chrome holds another Google account still signs in.
 */
export function PairPhoneQr({ url: pairUrl, toDataUrl = defaultToDataUrl, mintCode = mintSignInCode }: Props) {
  const { code, ready } = useSignInCode(true, mintCode);
  const url = withSignInCode(pairUrl, code);
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [copy, setCopy] = useState<"idle" | "copied" | "failed">("idle");

  useEffect(() => {
    let live = true;
    setSrc(null);
    setFailed(false);
    // Wait for the first sign-in code, so the QR never shows a link without one that's coming.
    if (!ready) return;
    toDataUrl(url).then(
      (s) => live && setSrc(s),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- regenerate only when the URL changes
  }, [url, ready]);

  // The clipboard needs a secure context: missing on an http LAN page.
  const onCopy = () => {
    if (!navigator.clipboard) return setCopy("failed");
    navigator.clipboard.writeText(url).then(
      () => setCopy("copied"),
      () => setCopy("failed"),
    );
  };

  return (
    <div className="pair-qr">
      {src ? (
        <img src={src} alt="QR code to pair a phone" width={240} height={240} />
      ) : (
        <p className="muted small">{failed ? "Couldn't draw the QR code, use the link" : "Drawing QR code…"}</p>
      )}
      <div className="pair-steps">
        <ol>
          <li>Open the camera app on the phone.</li>
          <li>Scan this code.</li>
          <li>Tap Start and stand the phone facing the room.</li>
        </ol>
        {ready && (
          <>
            {code && <p className="muted small">Scanning this signs the phone in to your account.</p>}
            <button type="button" onClick={onCopy} data-link={url}>
              {copy === "copied" ? "Copied" : "Copy link"}
            </button>
            {copy === "failed" && (
              <label className="pair-link-fallback small">
                Couldn't copy. Select the link:
                <input aria-label="Pairing link" name="pairingLink" autoComplete="off" readOnly value={url} onFocus={(e) => e.currentTarget.select()} />
              </label>
            )}
          </>
        )}
      </div>
    </div>
  );
}
