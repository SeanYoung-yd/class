import { useLocation } from 'react-router-dom';
import { AppRoutes } from '@/app/routes';
import { ErrorBoundary } from '@/app/ErrorBoundary';

export default function App() {
  const location = useLocation();
  return <ErrorBoundary routeKey={location.key}><AppRoutes /></ErrorBoundary>;
}
