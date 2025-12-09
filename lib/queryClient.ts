
import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // OPTIMIZATION: Data remains "fresh" for 5 minutes. 
      // This prevents the system from re-fetching data immediately after loading, 
      // which is the main cause of the "freezing after 1 minute" issue.
      staleTime: 1000 * 60 * 5, 
      
      // Keep unused data in memory for 15 minutes before garbage collecting
      gcTime: 1000 * 60 * 15, 
      
      retry: 1,
      
      refetchOnMount: false, // Don't refetch just because component remounted if data is fresh
      refetchOnWindowFocus: false, // CRITICAL: Prevent refetch storm when clicking back to the tab
      refetchOnReconnect: false,
      networkMode: 'always',
    },
    mutations: {
        retry: 0,
        networkMode: 'always'
    }
  },
});
