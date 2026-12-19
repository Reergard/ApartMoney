import { lazy, Suspense } from 'react';
import { RouterProvider } from 'react-router';
import { Providers } from './app/providers';
import { router } from './app/router';

// Экран спайков есть только в сборке `vite build --mode spike`. В обычной сборке
// условие ложно на этапе компиляции, и Vite выбрасывает этот импорт целиком.
const DiagnosticsScreen =
  import.meta.env.MODE === 'spike' ? lazy(() => import('./diagnostics/DiagnosticsScreen')) : null;

export default function App() {
  if (DiagnosticsScreen) {
    return (
      <Suspense fallback={null}>
        <DiagnosticsScreen />
      </Suspense>
    );
  }
  return (
    <Providers>
      <RouterProvider router={router} />
    </Providers>
  );
}
