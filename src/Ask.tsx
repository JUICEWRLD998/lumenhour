import { AlertDialog, Button } from "@heroui/react";
import { useState } from "react";
import { sayError } from "./format.ts";
import { Problem } from "./ui.tsx";

/** A button for something that cannot be taken back. It says what will happen before it does it. */
export function Ask({ label, title, text, act }: { label: string; title: string; text: string; act: () => Promise<unknown> }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const go = async () => {
    setBusy(true);
    setProblem("");
    try {
      await act();
      setOpen(false);
    } catch (e) {
      setProblem(sayError(e));
    }
    setBusy(false);
  };
  return (
    <AlertDialog isOpen={open} onOpenChange={setOpen}>
      <Button size="sm" variant="tertiary">{label}</Button>
      <AlertDialog.Backdrop>
        <AlertDialog.Container>
          <AlertDialog.Dialog>
            <AlertDialog.Header><AlertDialog.Heading>{title}</AlertDialog.Heading></AlertDialog.Header>
            <AlertDialog.Body className="grid gap-3">
              <p>{text}</p>
              {problem && <Problem>{problem}</Problem>}
            </AlertDialog.Body>
            <AlertDialog.Footer>
              <Button variant="tertiary" onPress={() => setOpen(false)}>Keep it</Button>
              <Button isPending={busy} onPress={go}>{busy ? "Asking the contract" : label}</Button>
            </AlertDialog.Footer>
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </AlertDialog>
  );
}
