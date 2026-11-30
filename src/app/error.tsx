"use client";

export default function Error({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="rounded border border-red-300 bg-red-50 p-4 text-sm text-red-800">
      <h1 className="font-semibold">Something went wrong</h1>
      <p>We couldn’t complete your request.</p>
      <button onClick={reset} className="mt-3 rounded bg-red-700 px-3 py-1.5 text-white">
        Try again
      </button>
    </div>
  );
}
