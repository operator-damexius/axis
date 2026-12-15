"use client";

export default function MessagesError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="portal-content">
      <div className="page-heading"><h1>Messages</h1></div>
      <p>Something went wrong. Check your selection and try again.</p>
      <button className="button button-outline" onClick={reset}>Try again</button>
    </div>
  );
}
