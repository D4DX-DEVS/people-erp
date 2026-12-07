import { useState } from "react";
import { Header } from "./Header";
import { Sidebar } from "./Sidebar";
import { FranchiseFilter } from "./FranchiseFilter";
import { useCrossFranchise } from "@/hooks/useCrossFranchise";
import { useCompactUI } from "@/hooks/useCompactUI";

interface LayoutProps {
  children: React.ReactNode;
}

export function Layout({ children }: LayoutProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { selectedFranchise, isCrossFranchise } = useCrossFranchise();

  // Compact scale for the admin panel (see index.css → html.compact-ui)
  useCompactUI();

  return (
    <div className="app-canvas min-h-screen">
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <div className="flex min-h-screen flex-col md:pl-64 print:pl-0">
        <Header onMenuClick={() => setSidebarOpen(!sidebarOpen)} />
        <main className="app-main relative flex-1">
          {/* Soft brand light in the top corner of the canvas. */}
          <div aria-hidden className="pointer-events-none absolute right-0 top-0 h-80 w-80 rounded-full bg-primary/[0.07] blur-3xl" />
          <div className="relative mx-auto w-full max-w-[1600px] px-3 py-4 md:px-5 md:py-6 lg:px-6">
            <FranchiseFilter className="mb-5" />
            <div key={isCrossFranchise ? `cf-${selectedFranchise}` : 'single'}>
              {children}
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
