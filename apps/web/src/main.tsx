import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiError } from './lib/api';
import { meKey } from './lib/auth';
import { App } from './App';
import './index.css';

/** The plan changed under the user (admin edit, trial ended): refresh what the UI shows. */
const PLAN_ERRORS = new Set(['subscription_inactive', 'feature_unavailable', 'plan_limit']);
function refreshMeOnPlanError(err: unknown) {
  if (err instanceof ApiError && PLAN_ERRORS.has(err.code)) {
    void queryClient.invalidateQueries({ queryKey: meKey });
  }
}

const queryClient: QueryClient = new QueryClient({
  queryCache: new QueryCache({ onError: refreshMeOnPlanError }),
  mutationCache: new MutationCache({ onError: refreshMeOnPlanError }),
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      retry: (count, err) =>
        !(err instanceof ApiError && err.status >= 400 && err.status < 500) && count < 2,
    },
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
