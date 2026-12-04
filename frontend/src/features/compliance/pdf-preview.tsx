'use client';

import { GlobalWorkerOptions, getDocument } from 'pdfjs-dist';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';

GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url,
).toString();

export default function PdfPreview({ url }: { url: string }) {
  const [pdf, setPdf] = useState<PDFDocumentProxy>();
  const [pageNumber, setPageNumber] = useState(1);
  const [renderedPage, setRenderedPage] = useState(0);
  const [failed, setFailed] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const loading = getDocument({
      url,
      withCredentials: true,
    });
    let active = true;
    void loading.promise.then(
      (document) => {
        if (active) setPdf(document);
      },
      () => {
        if (active) setFailed(true);
      },
    );
    return () => {
      active = false;
      void loading.destroy().catch(() => {});
    };
  }, [url]);

  useEffect(() => {
    const target = canvas.current;
    if (!pdf || !target) return;
    let active = true;
    let rendering: RenderTask | undefined;
    void pdf
      .getPage(pageNumber)
      .then(async (page) => {
        if (!active) return;
        const natural = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({
          scale: 1600 / Math.max(natural.width, natural.height),
        });
        target.width = Math.ceil(viewport.width);
        target.height = Math.ceil(viewport.height);
        rendering = page.render({ canvas: target, viewport });
        await rendering.promise;
        if (active) setRenderedPage(pageNumber);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
      rendering?.cancel();
    };
  }, [pdf, pageNumber]);

  if (failed) {
    return (
      <p role="alert">
        Preview unavailable. You can still download the document.
      </p>
    );
  }

  return (
    <div className="grid gap-3">
      {pdf && pdf.numPages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={pageNumber === 1 || renderedPage !== pageNumber}
            onClick={() => setPageNumber(pageNumber - 1)}
          >
            Previous page
          </Button>
          <span aria-live="polite" className="text-sm tabular-nums">
            Page {pageNumber} of {pdf.numPages}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={
              pageNumber === pdf.numPages || renderedPage !== pageNumber
            }
            onClick={() => setPageNumber(pageNumber + 1)}
          >
            Next page
          </Button>
        </div>
      )}
      {renderedPage !== pageNumber && <p role="status">Loading preview…</p>}
      <canvas
        ref={canvas}
        hidden={renderedPage !== pageNumber}
        role="img"
        aria-label={`PDF page ${pageNumber}`}
        className="h-auto w-full border bg-white"
      />
    </div>
  );
}
