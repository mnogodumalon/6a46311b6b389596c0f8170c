import '@/lib/sentry';
import { lazy, Suspense } from 'react';
import { HashRouter, Routes, Route } from 'react-router-dom';
import { ActionsProvider } from '@/context/ActionsContext';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { ErrorBusProvider } from '@/components/ErrorBus';
import { Layout } from '@/components/Layout';
import DashboardOverview from '@/pages/DashboardOverview';
import AdminPage from '@/pages/AdminPage';
import PatientenPage from '@/pages/PatientenPage';
import PatientenDetailPage from '@/pages/PatientenDetailPage';
import TerminePage from '@/pages/TerminePage';
import TermineDetailPage from '@/pages/TermineDetailPage';
import PublicFormPatienten from '@/pages/public/PublicForm_Patienten';
import PublicFormTermine from '@/pages/public/PublicForm_Termine';
// <public:imports>
// </public:imports>
// <custom:imports>
// </custom:imports>

export default function App() {
  return (
    <ErrorBoundary>
      <ErrorBusProvider>
        <HashRouter>
          <ActionsProvider>
            <Routes>
              <Route path="public/6a46310362b919fe1447589f" element={<PublicFormPatienten />} />
              <Route path="public/6a463107fd199de6fb6258a6" element={<PublicFormTermine />} />
              {/* <public:routes> */}
              {/* </public:routes> */}
              <Route element={<Layout />}>
                <Route index element={<DashboardOverview />} />
                <Route path="patienten" element={<PatientenPage />} />
                <Route path="patienten/:id" element={<PatientenDetailPage />} />
                <Route path="termine" element={<TerminePage />} />
                <Route path="termine/:id" element={<TermineDetailPage />} />
                <Route path="admin" element={<AdminPage />} />
                {/* <custom:routes> */}
                {/* </custom:routes> */}
              </Route>
            </Routes>
          </ActionsProvider>
        </HashRouter>
      </ErrorBusProvider>
    </ErrorBoundary>
  );
}
