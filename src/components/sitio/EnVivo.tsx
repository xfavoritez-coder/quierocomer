// «Míralo en vivo»: link a un cliente real que usa el producto (se abre en otra pestaña).
export const EN_VIVO = {
  carta: { href: "https://quierocomer.com/qr/alleria-pizza", texto: "Mira la carta de Alleria en vivo" },
  tienda: { href: "https://quierocomer.com/ecommerce/marca/kojo-sushi", texto: "Mira la tienda de Kojo Sushi en vivo" },
  loyalty: { href: "https://quierocomer.com/fidelidad/hand-roll", texto: "Mira la fidelización de Hand Roll en vivo" },
} as const;

export default function EnVivo({ cual, className }: { cual: keyof typeof EN_VIVO; className?: string }) {
  const v = EN_VIVO[cual];
  return (
    <a className={`envivo${className ? " " + className : ""}`} href={v.href} target="_blank" rel="noopener">
      <i aria-hidden="true" />{v.texto}<span aria-hidden="true">↗</span>
    </a>
  );
}
