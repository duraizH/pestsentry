import { Link } from 'react-router-dom';
import { LogoMark } from '../components/Logo';

export default function NotFound() {
  return (
    <div className="grid-bg grid min-h-screen place-items-center px-6 text-center">
      <div>
        <LogoMark className="mx-auto h-16 w-16" />
        <div className="mt-6 font-mono text-sm text-sentry-400">404 · area cleared</div>
        <h1 className="mt-2 font-display text-4xl font-bold">Nothing crawling here.</h1>
        <p className="mt-2 text-fog-400">The page you're looking for doesn't exist or was moved.</p>
        <Link to="/" className="btn-primary mt-8">Back to safety</Link>
      </div>
    </div>
  );
}
