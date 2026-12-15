import { encode } from "uqr";

/**
 * QR code de configuration de l'application d'authentification (URI
 * otpauth://), dessiné en SVG à partir de la matrice : aucun HTML injecté,
 * aucun appel externe. Sur un téléphone, le lien ouvre directement
 * l'application ; la clé affichée à côté se saisit à la main.
 */
export function QrTotp({ uri }: { uri: string }) {
  const { data, size } = encode(uri, { ecc: "M", border: 2 });
  const trace = data
    .flatMap((ligne, y) => ligne.map((noir, x) => (noir ? `M${x} ${y}h1v1h-1z` : "")))
    .join("");
  return (
    <div className="space-y-2">
      <svg
        role="img"
        aria-label="QR code de configuration de l'application d'authentification"
        viewBox={`0 0 ${size} ${size}`}
        className="h-48 w-48 rounded-md bg-white"
        shapeRendering="crispEdges"
      >
        <path d={trace} fill="#000" />
      </svg>
      <p className="text-sm">
        <a href={uri} className="underline">
          Ouvrir dans l&apos;application d&apos;authentification (sur ce téléphone)
        </a>
      </p>
    </div>
  );
}
