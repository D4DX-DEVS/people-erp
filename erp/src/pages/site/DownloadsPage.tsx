import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SiteShell, PageHero, PageBody } from "@/components/site/SiteShell";
import { SiteBreadcrumbs } from "@/components/site/SiteBreadcrumbs";
import { BrochureGrid } from "@/components/site/BrochureGrid";
import { website } from "@/lib/api";

interface BrochureItem {
  _id: string;
  title: string;
  description?: string;
  fileUrl: string;
  fileName?: string;
  category?: string;
  coverImageUrl?: string;
}

export default function DownloadsPage() {
  const [items, setItems] = useState<BrochureItem[]>([]);
  const [pagination, setPagination] = useState<{ page: number; pages: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    (async () => {
      try {
        const res: any = await website.getPublicBrochures({ page, limit: 12 });
        if (!mounted) return;
        if (res.success) {
          setItems(res.data?.brochures || []);
          setPagination(res.data?.pagination || null);
        }
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => { mounted = false; };
  }, [page]);

  return (
    <SiteShell>
      <PageHero pageKey="downloads" />
      <SiteBreadcrumbs items={[{ label: "Downloads" }]} />

      <PageBody>
        {loading ? (
          <div className="flex h-64 items-center justify-center">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
          </div>
        ) : items.length === 0 ? (
          <p className="py-20 text-center text-muted-foreground">No downloads available yet.</p>
        ) : (
          <>
            <BrochureGrid items={items} className="md:grid-cols-2 lg:grid-cols-3" />

            {pagination && pagination.pages > 1 && (
              <div className="mt-10 flex items-center justify-center gap-4">
                <Button
                  variant="outline"
                  size="sm"
                  className="rounded-full"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft className="mr-1 h-4 w-4" /> Prev
                </Button>
                <span className="text-sm text-muted-foreground">Page {page} of {pagination.pages}</span>
                <Button
                  variant="outline"
                  size="sm"
                  className="rounded-full"
                  disabled={page >= pagination.pages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next <ChevronRight className="ml-1 h-4 w-4" />
                </Button>
              </div>
            )}
          </>
        )}
      </PageBody>
    </SiteShell>
  );
}
