import Link from "next/link";
import type { Attention } from "@/app/dal/attention";
import { RowArrow } from "@/components/kit";

export function AttentionList({ items }: { items: Attention[] }) {
  if (!items.length) return <p className="panel-empty">All clear. Scans are running and nothing is overdue.</p>;
  return (
    <ul className="list">
      {items.map((item) => (
        <li key={item.key}>
          <Link href={item.href} className="site-link">
            <span className="grow">
              <b>{item.title}</b>
              <small>{item.detail}</small>
            </span>
            <RowArrow />
          </Link>
        </li>
      ))}
    </ul>
  );
}
