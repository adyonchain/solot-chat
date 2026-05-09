type Props = { size?: number; className?: string };

/**
 * Logo: "Solot" — geometric cat-arch silhouette.
 *
 * A curved dome with two pointed ear-triangles on top and a semicircular
 * cutout at the base, forming an archway. Drawn as a single SVG path with
 * `fillRule="evenodd"` (outer shape minus inner arch) using `currentColor`,
 * so it picks up whatever text color the parent sets — works on both the
 * golden-sand light theme and the space-indigo dark theme.
 */
export function Logo({ size = 32, className = "" }: Props) {
  return (
    <svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      className={className}
      role="img"
      aria-label="Solot — cat copilot"
      style={{
        filter: "drop-shadow(0 1px 0 hsl(var(--accent) / 0.45))",
      }}
    >
      {/*
        Outer shape, drawn clockwise from the left ear tip:
          1. Down the inner edge of the left ear to a notch at (38,42)
          2. Smooth curve across the brow (ears flank the dome top)
          3. Up the inner edge of the right ear to its tip (74,12)
          4. Down the outer edge of the right ear (82,40)
          5. Curve down-and-out to the bottom-right base (90,82)
          6. Across the bottom to the left base (10,82)
          7. Curve up the left side back to the outer edge of the left ear
          8. Up to the left ear tip — close.

        Inner arch (subtracted via evenodd): a half-circle at the bottom
        center, opening downward, that creates the archway.
      */}
      <path
        fill="currentColor"
        fillRule="evenodd"
        d="
          M 30 14
          L 38 38
          C 42 36 46 35 50 35
          C 54 35 58 36 62 38
          L 70 14
          L 78 40
          C 86 54 90 70 90 84
          L 10 84
          C 10 70 14 54 22 40
          Z
          M 38 84
          L 38 68
          C 38 60 43 55 50 55
          C 57 55 62 60 62 68
          L 62 84
          Z
        "
      />
    </svg>
  );
}
