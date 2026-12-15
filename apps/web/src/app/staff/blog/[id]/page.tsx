import { AdminBlogEditor } from "@/features/admin/blog";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <AdminBlogEditor postId={id} />;
}
