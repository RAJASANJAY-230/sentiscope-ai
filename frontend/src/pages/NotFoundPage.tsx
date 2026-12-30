import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/common/EmptyState";
import { SearchX } from "lucide-react";

export function NotFoundPage() {
  return (
    <Card>
      <EmptyState
        icon={SearchX}
        title="Page not found"
        description="That page does not exist. Use the navigation to return to the analyzer."
        action={<Link to="/"><Button variant="primary">Back to analyzer</Button></Link>}
      />
    </Card>
  );
}
