import { X } from "lucide-react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import type { AuthClientSession } from "@/lib/auth-client";
import { LoginForm } from "./forms/login";

export function AuthDialog({
  button,
  session,
  children,
  callbackUrl = "/dashboard",
}: {
  button: React.ReactNode;
  session: AuthClientSession | null;
  children: React.ReactNode;
  callbackUrl?: string;
}) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>{button}</AlertDialogTrigger>
      <AlertDialogContent className="p-8">
        <AlertDialogCancel
          variant="secondary"
          size="icon-sm"
          className="absolute top-4 right-4"
        >
          <X />
        </AlertDialogCancel>
        <AlertDialogHeader className="sr-only">
          <AlertDialogTitle></AlertDialogTitle>
        </AlertDialogHeader>
        {session?.user ? children : <LoginForm callbackUrl={callbackUrl} />}
      </AlertDialogContent>
    </AlertDialog>
  );
}
