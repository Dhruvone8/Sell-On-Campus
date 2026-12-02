import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Messages",
  robots: {
    index: false,
    follow: false,
  },
};

export default function ConversationsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
