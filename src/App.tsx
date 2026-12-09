import { AppRoutes } from '@/app/routes';
import { ErrorBoundary } from '@/app/ErrorBoundary';
export default function App() {
  return <ErrorBoundary><AppRoutes /></ErrorBoundary>;
}
