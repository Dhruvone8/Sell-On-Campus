import * as React from "react";
import type { Metadata } from "next";
import { EditListingContent } from "./edit-listing-content";

interface PageProps {
  params: Promise<{ id: string }>;
}

export const metadata: Metadata = {
  title: "Edit Listing",
  description: "Update details, price, condition, and status for your campus listing.",
  robots: {
    index: false,
    follow: false,
  },
};

export default async function EditListingPage({ params }: PageProps) {
  const { id } = await params;

  return <EditListingContent id={id} />;
}
