import { AuthPage } from "@/features/auth/auth-page";

export const metadata = { title: "Sign up | Krikbuzz Live" };

export default async function Page({ searchParams }: PageProps<"/signup">) {
  return <AuthPage mode="signup" match={(await searchParams).match} />;
}
