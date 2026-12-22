import { AuthPage } from "@/features/auth/auth-page";

export const metadata = { title: "Log in | Krikbuzz Live" };

export default function Page() {
  return <AuthPage mode="login" />;
}
