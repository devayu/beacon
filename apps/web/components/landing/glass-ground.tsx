import styles from "./glass-ground.module.css";

const FLUTES = 16;

/** A soft light seen through reeded glass: the ground of the landing page
 *  and the account screens. Static and decorative. Size it from the parent
 *  with --ground-height and fade it with --ground-mask. */
export function GlassGround({ className }: { className?: string }) {
  return (
    <div
      className={className ? `${styles.ground} ${className}` : styles.ground}
      aria-hidden="true"
    >
      {Array.from({ length: FLUTES }, (_, i) => (
        <i
          key={i}
          style={
            {
              "--i": i,
              // Each flute bends the light by a different amount.
              "--bend": `${((i * 7) % 5) - 2}`,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}
