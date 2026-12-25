import QRCode from "qrcode";

const QUIET_ZONE = 4;

export function QrCode({ value, label }: { value: string; label: string }) {
  const { modules } = QRCode.create(value, { errorCorrectionLevel: "M" });
  const { size, data } = modules;
  let path = "";
  for (let row = 0; row < size; row += 1) {
    for (let column = 0; column < size; column += 1) {
      if (data[row * size + column]) path += `M${column + QUIET_ZONE} ${row + QUIET_ZONE}h1v1h-1z`;
    }
  }
  const full = size + QUIET_ZONE * 2;
  return (
    <svg viewBox={`0 0 ${full} ${full}`} role="img" aria-label={label} shapeRendering="crispEdges" className="w-full max-w-64 rounded-card border border-line">
      <rect width={full} height={full} className="fill-surface" />
      <path d={path} className="fill-ink" />
    </svg>
  );
}
