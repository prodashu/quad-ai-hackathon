import type { Metadata } from "next";
import CallReport from "@/components/CallReport";

// Private: the report is read from the visitor's own device, so search engines get nothing useful.
export const metadata: Metadata = { title: "Call report · PauseLine", robots: { index: false, follow: false } };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <CallReport id={Number(id)} />;
}
