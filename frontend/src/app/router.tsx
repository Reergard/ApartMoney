import { createBrowserRouter } from 'react-router';
import { OnboardingScreen } from '../onboarding/OnboardingScreen';
import { PaymentsScreen } from '../payments/PaymentsScreen';
import { MoreScreen } from '../settings/MoreScreen';
import { TimelineScreen } from '../timeline/TimelineScreen';
import { TransactionsScreen } from '../transactions/TransactionsScreen';
import { Base } from './Base';
import { RouteError } from './StatusScreen';

/** Маршруты. Вкладки живут внутри `Base`, онбординг — без таб-бара. */
export const router = createBrowserRouter([
  { path: '/onboarding', element: <OnboardingScreen />, errorElement: <RouteError /> },
  {
    path: '/',
    element: <Base />,
    errorElement: <RouteError />,
    children: [
      { index: true, element: <TimelineScreen /> },
      { path: 'payments', element: <PaymentsScreen /> },
      { path: 'transactions', element: <TransactionsScreen /> },
      { path: 'more', element: <MoreScreen /> },
    ],
  },
]);
