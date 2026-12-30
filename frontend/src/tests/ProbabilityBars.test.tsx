import { render, screen } from "@testing-library/react";
import { ProbabilityBars } from "@/components/analyzer/ProbabilityBars";

describe("ProbabilityBars", () => {
  it("renders each class with its model-provided percentage", () => {
    render(<ProbabilityBars probabilities={{ positive: 0.946, neutral: 0.041, negative: 0.013 }} />);
    expect(screen.getByTestId("prob-positive")).toHaveTextContent("94.6%");
    expect(screen.getByTestId("prob-neutral")).toHaveTextContent("4.1%");
    expect(screen.getByTestId("prob-negative")).toHaveTextContent("1.3%");
  });
});
