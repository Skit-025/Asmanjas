import { Link } from "react-router-dom";

import { Button } from "../components/common/Button";

export function NotFoundPage() {
  return (
    <div className="mx-auto flex max-w-xl flex-col items-center justify-center px-4 py-24 text-center">
      <p className="text-sm font-semibold uppercase tracking-widest text-accent">
        404
      </p>
      <h1 className="mt-2 font-serif text-3xl font-semibold text-ink">
        Page not found
      </h1>
      <p className="mt-3 text-sm leading-relaxed text-ink-muted">
        The page you are looking for does not exist or may have been moved.
      </p>
      <div className="mt-8 flex gap-3">
        <Link to="/home">
          <Button variant="primary">Go home</Button>
        </Link>
        <Link to="/library">
          <Button variant="secondary">Browse library</Button>
        </Link>
      </div>
    </div>
  );
}
