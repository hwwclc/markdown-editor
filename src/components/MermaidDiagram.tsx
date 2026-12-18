import { useEffect, useId, useRef, useState } from 'react';
import mermaid from 'mermaid';

interface MermaidDiagramProps {
  code: string;
  isDark: boolean;
}

export default function MermaidDiagram({ code, isDark }: MermaidDiagramProps) {
  const rawId = useId();
  const seq = useRef(0);
  const [svg, setSvg] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    seq.current += 1;
    const elemId = `mmd${rawId.replace(/[^a-zA-Z0-9]/g, '')}${seq.current}`;

    const run = async () => {
      try {
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: 'loose',
          theme: isDark ? 'dark' : 'neutral',
          fontFamily: 'inherit',
        });
        const result = await mermaid.render(elemId, code.trim());
        if (!cancelled) {
          setSvg(result.svg);
          setError('');
        }
      } catch (err) {
        if (!cancelled) {
          setSvg('');
          setError(String(err).split('\n')[0]);
        }
      }
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [code, isDark, rawId]);

  if (error) {
    return (
      <div className="my-4 rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm text-destructive">
        <p className="font-medium">图表语法有误</p>
        <p className="mt-1 break-all font-mono text-xs opacity-80">{error}</p>
      </div>
    );
  }

  return <div className="mermaid-block" dangerouslySetInnerHTML={{ __html: svg }} />;
}
