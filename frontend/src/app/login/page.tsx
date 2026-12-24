import { AuthPage } from "@/features/auth/auth-page";

export const metadata = { title: "Log in | Krikbuzz Live" };

export default async function Page({ searchParams }: PageProps<"/login">) {
  return <AuthPage mode="login" match={(await searchParams).match} />;
}
