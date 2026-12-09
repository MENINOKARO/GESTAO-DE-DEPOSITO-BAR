import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Camera, ClipboardPaste, FileCode2, FolderOpen, QrCode, X } from 'lucide-react';
import {
  interpretarCodigoDocumento,
  parseXmlNfe,
  type DocumentoFiscalLido
} from '../../utils/leitorDocumentosFiscais';

interface LeitorDocumentoBarProps {
  titulo?: string;
  subtitulo?: string;
  onDocumentoLido: (doc: DocumentoFiscalLido) => void;
  historicoFornecedores?: Array<{ nome: string; obs?: string }>;
  permitirXml?: boolean;
  ocupado?: boolean;
  onArquivoFotoPdf?: (e: ChangeEvent<HTMLInputElement>) => void;
  onTirarFotoClick?: () => void;
  fotoCameraAberta?: boolean;
  anexoNome?: string;
  onRemoverAnexo?: () => void;
}

export function LeitorDocumentoBar({
  titulo = '📲 Leitura Automática (Boleto, PIX QR, NF-e / Código de Barras)',
  subtitulo = 'Lê automaticamente fornecedor, valor, vencimento, forma de pagamento e itens',
  onDocumentoLido,
  historicoFornecedores,
  permitirXml = true,
  ocupado = false,
  onArquivoFotoPdf,
  onTirarFotoClick,
  fotoCameraAberta = false,
  anexoNome,
  onRemoverAnexo
}: LeitorDocumentoBarProps) {
  const [scannerAberto, setScannerAberto] = useState(false);
  const [scannerMsg, setScannerMsg] = useState('');
  const [colarAberto, setColarAberto] = useState(false);
  const [codigoColado, setCodigoColado] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  function fecharScanner() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setScannerAberto(false);
  }

  useEffect(() => () => fecharScanner(), []);

  async function abrirScannerLive() {
    if (scannerAberto) {
      fecharScanner();
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setColarAberto(true);
      setScannerMsg('Câmera indisponível neste navegador. Cole o código/PIX abaixo.');
      return;
    }
    fecharScanner();
    setScannerAberto(true);
    setScannerMsg('Iniciando câmera...');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } }
      });
      streamRef.current = stream;
      window.setTimeout(() => {
        if (videoRef.current && streamRef.current) {
          videoRef.current.srcObject = streamRef.current;
          void videoRef.current.play();
        }
      }, 60);

      const DetectorCtor = (window as unknown as {
        BarcodeDetector?: new (opts?: { formats?: string[] }) => {
          detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>>;
        };
      }).BarcodeDetector;

      if (!DetectorCtor) {
        setColarAberto(true);
        setScannerMsg('Leitor ao vivo indisponível neste navegador — cole o código abaixo ou importe XML.');
        return;
      }

      setScannerMsg('Aponte para o QR Code (PIX / NFC-e) ou Código de Barras do Boleto...');
      const detector = new DetectorCtor({
        formats: ['qr_code', 'itf', 'code_128', 'ean_13', 'ean_8']
      });
      const loop = async () => {
        if (!streamRef.current || !videoRef.current) return;
        try {
          const codes = await detector.detect(videoRef.current);
          if (codes.length > 0 && codes[0].rawValue) {
            const raw = String(codes[0].rawValue).trim();
            fecharScanner();
            onDocumentoLido(interpretarCodigoDocumento(raw, historicoFornecedores));
            return;
          }
        } catch (err) {
          console.warn('[LeitorDocumentoBar] Falha pontual no frame do scanner:', err);
        }
        if (streamRef.current) {
          window.setTimeout(() => void loop(), 300);
        }
      };
      void loop();
    } catch (err) {
      console.warn('[LeitorDocumentoBar] Erro ao abrir câmera:', err);
      fecharScanner();
      setColarAberto(true);
      setScannerMsg('Não foi possível abrir a câmera. Cole o código de barras ou PIX abaixo.');
    }
  }

  function handleInterpretarColado() {
    const raw = codigoColado.trim();
    if (!raw) return;
    onDocumentoLido(interpretarCodigoDocumento(raw, historicoFornecedores));
    setCodigoColado('');
    setColarAberto(false);
  }

  async function handleImportarXml(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const texto = await file.text();
      const doc = parseXmlNfe(texto);
      if (doc) {
        onDocumentoLido(doc);
      } else {
        onDocumentoLido({
          tipo: 'CODIGO_DESCONHECIDO',
          codigoOriginal: file.name,
          resumo: 'Arquivo XML não reconhecido como NF-e/NFC-e válida.'
        });
      }
    } catch (err) {
      console.warn('[LeitorDocumentoBar] Erro ao ler XML:', err);
    }
  }

  return (
    <div style={{ background: 'rgba(139, 92, 246, 0.08)', border: '1px solid rgba(139, 92, 246, 0.3)', borderRadius: 12, padding: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
        <div>
          <strong style={{ fontSize: 12.5, color: '#c084fc' }}>{titulo}</strong>
          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{subtitulo}</div>
        </div>
        {anexoNome && <span className="badge badge-ok">📎 {anexoNome}</span>}
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <button
          type="button"
          className="btn btn-xs"
          style={{ padding: '7px 11px', borderColor: '#38bdf8', color: '#38bdf8' }}
          disabled={ocupado}
          onClick={() => void abrirScannerLive()}
        >
          <QrCode size={14} />
          <span>{scannerAberto ? 'Fechar Scanner' : '📲 Ler QR / Barras'}</span>
        </button>

        <button
          type="button"
          className="btn btn-xs"
          style={{ padding: '7px 11px', borderColor: '#a78bfa', color: '#c4b5fd' }}
          disabled={ocupado}
          onClick={() => setColarAberto((v) => !v)}
        >
          <ClipboardPaste size={14} />
          <span>📋 Colar Código / PIX</span>
        </button>

        {permitirXml && (
          <label className="btn btn-xs" style={{ cursor: ocupado ? 'wait' : 'pointer', padding: '7px 11px', borderColor: '#34d399', color: '#6ee7b7' }}>
            <FileCode2 size={14} />
            <span>📄 Importar XML NF-e</span>
            <input
              type="file"
              accept=".xml,text/xml,application/xml"
              onChange={(ev) => void handleImportarXml(ev)}
              disabled={ocupado}
              style={{ display: 'none' }}
            />
          </label>
        )}

        {onTirarFotoClick && (
          <button
            type="button"
            className="btn btn-primary btn-xs"
            style={{ padding: '7px 11px' }}
            disabled={ocupado}
            onClick={onTirarFotoClick}
          >
            <Camera size={14} />
            <span>{ocupado ? 'Lendo...' : fotoCameraAberta ? 'Fechar Foto' : '📷 Tirar Foto'}</span>
          </button>
        )}

        {onArquivoFotoPdf && (
          <label className="btn btn-xs" style={{ cursor: ocupado ? 'wait' : 'pointer', padding: '7px 11px' }}>
            <FolderOpen size={14} />
            <span>📁 Foto / PDF</span>
            <input
              type="file"
              accept="image/*,application/pdf"
              onChange={onArquivoFotoPdf}
              disabled={ocupado}
              style={{ display: 'none' }}
            />
          </label>
        )}

        {anexoNome && onRemoverAnexo && (
          <button type="button" className="btn btn-danger btn-xs" style={{ padding: '7px 10px' }} onClick={onRemoverAnexo}>
            <X size={13} /> Remover Anexo
          </button>
        )}
      </div>

      {scannerAberto && (
        <div style={{ marginTop: 10, background: '#020617', borderRadius: 10, padding: 8, textAlign: 'center' }}>
          <video ref={videoRef} playsInline muted style={{ width: '100%', maxHeight: 210, borderRadius: 8, objectFit: 'cover' }} />
          <div style={{ fontSize: 11.5, color: '#38bdf8', marginTop: 6 }}>{scannerMsg}</div>
        </div>
      )}

      {colarAberto && (
        <div style={{ marginTop: 10, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            className="field-input"
            style={{ flex: 1, minWidth: 200, fontSize: 12 }}
            placeholder="Cole linha digitável do boleto, PIX Copia e Cola ou Chave/URL NF-e..."
            value={codigoColado}
            onChange={(e) => setCodigoColado(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleInterpretarColado();
              }
            }}
          />
          <button type="button" className="btn btn-primary btn-xs" style={{ padding: '8px 12px' }} onClick={handleInterpretarColado}>
            Interpretar
          </button>
        </div>
      )}
    </div>
  );
}
