"use client";

import { useState } from "react";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import CircularProgress from "@mui/material/CircularProgress";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import CheckIcon from "@mui/icons-material/Check";
import ContactPhoneIcon from "@mui/icons-material/ContactPhoneOutlined";
import DownloadIcon from "@mui/icons-material/Download";
import { exportFileName } from "@/lib/vcard";

type Summary = { total: number; parts: number; partSize: number };

/** Admin button + dialog to download every patient as .vcf files of 1,000 contacts each. */
export function ExportContactsDialog() {
  const [open, setOpen] = useState(false);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState<number | null>(null);
  const [done, setDone] = useState<number[]>([]);

  async function openDialog() {
    setOpen(true);
    setError(null);
    try {
      const res = await fetch("/contacts/export", { cache: "no-store" });
      if (!res.ok) throw new Error();
      setSummary(await res.json());
    } catch {
      setError("No se pudo calcular la cantidad de contactos.");
    }
  }

  async function download(part: number) {
    setDownloading(part);
    setError(null);
    try {
      const res = await fetch(`/contacts/export?part=${part}`, { cache: "no-store" });
      if (!res.ok) throw new Error();
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = exportFileName(part);
      a.click();
      URL.revokeObjectURL(url);
      setDone((d) => [...d, part]);
    } catch {
      setError(`No se pudo descargar la parte ${part}. Inténtalo de nuevo.`);
    } finally {
      setDownloading(null);
    }
  }

  const partCount = (part: number) =>
    summary ? Math.min(summary.partSize, summary.total - (part - 1) * summary.partSize) : 0;

  return (
    <>
      <Button variant="outlined" startIcon={<ContactPhoneIcon />} onClick={openDialog} sx={{ bgcolor: "background.paper", whiteSpace: "nowrap" }}>
        Exportar contactos
      </Button>
      <Dialog open={open} onClose={() => downloading === null && setOpen(false)} fullWidth maxWidth="xs">
        <DialogTitle>Exportar contactos al teléfono</DialogTitle>
        <DialogContent>
          <Stack spacing={2}>
            <Typography variant="body2" color="text.secondary">
              Descarga los archivos y en el celular Android abre <strong>Contactos → Ajustes → Importar</strong> y elige cada
              archivo <strong>.vcf</strong>. También puedes importarlos en <strong>contacts.google.com</strong>.
            </Typography>
            {!summary && !error && (
              <Stack sx={{ alignItems: "center", py: 2 }}>
                <CircularProgress size={28} />
              </Stack>
            )}
            {summary && (
              <>
                <Typography variant="body2">
                  <strong>{summary.total.toLocaleString("es-PE")}</strong> pacientes con teléfono, en{" "}
                  <strong>{summary.parts}</strong> {summary.parts === 1 ? "archivo" : "archivos"} de hasta{" "}
                  {summary.partSize.toLocaleString("es-PE")}.
                </Typography>
                <Stack spacing={1}>
                  {Array.from({ length: summary.parts }, (_, i) => i + 1).map((part) => {
                    const isDone = done.includes(part);
                    const busy = downloading === part;
                    return (
                      <Button
                        key={part}
                        variant={isDone ? "outlined" : "contained"}
                        color={isDone ? "success" : "primary"}
                        disabled={downloading !== null}
                        onClick={() => download(part)}
                        startIcon={busy ? <CircularProgress size={18} color="inherit" /> : isDone ? <CheckIcon /> : <DownloadIcon />}
                        sx={{ justifyContent: "flex-start" }}
                      >
                        Parte {part} · {partCount(part).toLocaleString("es-PE")} contactos
                        {busy ? " · descargando…" : isDone ? " · descargada" : ""}
                      </Button>
                    );
                  })}
                </Stack>
                <Typography variant="caption" color="text.secondary">
                  Al descargar, esos pacientes quedan marcados como &quot;contacto descargado&quot;.
                </Typography>
              </>
            )}
            {error && <Alert severity="error">{error}</Alert>}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpen(false)} disabled={downloading !== null}>
            Cerrar
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
