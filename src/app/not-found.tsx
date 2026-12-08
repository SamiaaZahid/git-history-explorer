import Link from "next/link";

export default function NotFound() {
  return (
    <div className="min-h-screen bg-background text-on-surface flex flex-col items-center justify-center p-8 text-center gap-4">
      <h1 className="font-headline text-headline-lg">Page not found</h1>
      <p className="font-body text-body-md text-on-surface-variant max-w-md">
        The page you requested could not be found. Return to the home screen to
        analyze or open a repository.
      </p>
      <Link
        href="/"
        className="px-4 py-2 rounded-md bg-primary text-on-primary font-label text-label-lg hover:bg-electric-violet"
      >
        Back to Home
      </Link>
    </div>
  );
}
