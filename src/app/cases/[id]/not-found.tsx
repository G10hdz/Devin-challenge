import Link from "next/link";

export default function CaseNotFound() {
  return (
    <section className="rounded border bg-white p-4">
      <h1 className="text-xl font-semibold">Case not found</h1>
      <p className="mt-2 text-sm text-slate-600">We couldn’t find the requested case.</p>
      <Link href="/cases" className="mt-4 inline-block text-sm text-blue-700 underline">
        ← Back to queue
      </Link>
    </section>
  );
}
