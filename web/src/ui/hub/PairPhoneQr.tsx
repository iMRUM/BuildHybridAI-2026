import { useEffect, useState } from "react";
import QRCode from "qrcode";

type Props = { url: string; toDataUrl?: (text: string) => Promise<string> };

const defaultToDataUrl = (text: string) => QRCode.toDataURL(text, { margin: 1, width: 240 });

/** The QR code and link a phone opens to become a camera. */
export function PairPhoneQr({ url, toDataUrl = defaultToDataUrl }: Props) {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [copy, setCopy] = useState<"idle" | "copied" | "failed">("idle");

  useEffect(() => {
    let live = true;
    setSrc(null);
    setFailed(false);
    toDataUrl(url).then(
      (s) => live && setSrc(s),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- regenerate only when the URL changes
  }, [url]);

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
      <p className="pair-url small">{url}</p>
      <button type="button" onClick={onCopy}>
        {copy === "copied" ? "Copied" : "Copy"}
      </button>
      {copy === "failed" && <p className="muted small">Copy failed — select the link above</p>}
    </div>
  );
}
