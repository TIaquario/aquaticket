import { apiUrl } from './apiBase';

type ExportPayload = {
  reportTitle: string;
  data: unknown;
  startDate?: string;
  endDate?: string;
  selectedColumns?: string[];
  template?: 'operational' | 'director';
};

const downloadBlob = (blob: Blob, filename: string) => {
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.URL.revokeObjectURL(url);
};

const getDefaultPdfTemplate = (): 'operational' | 'director' => {
  try {
    const fromStorage = String(window.localStorage.getItem('report_pdf_default_template') || '')
      .trim()
      .toLowerCase();
    return fromStorage === 'operational' ? 'operational' : 'director';
  } catch {
    return 'director';
  }
};

export const exportCustomPdf = async (token: string, payload: ExportPayload, filename: string) => {
  const normalizedPayload: ExportPayload = {
    ...payload,
    template: payload.template ?? getDefaultPdfTemplate(),
  };

  const response = await fetch(apiUrl('/relatorios/catalogo/pdf-custom'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(normalizedPayload),
  });
  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(text || 'Falha ao exportar PDF');
  }
  const blob = await response.blob();
  downloadBlob(blob, filename);
};

export const exportCustomXlsx = async (
  token: string,
  payload: { reportTitle: string; data?: unknown; filename?: string; sheets?: Array<{ sheetName?: string; data?: unknown }> },
  filename: string
) => {
  const response = await fetch(apiUrl('/relatorios/catalogo/xlsx-custom'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(text || 'Falha ao exportar XLSX');
  }
  const blob = await response.blob();
  downloadBlob(blob, filename);
};
