import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AnalyzerPage } from "@/pages/AnalyzerPage";
import { PreferencesProvider } from "@/contexts/PreferencesContext";
import { ToastProvider } from "@/contexts/ToastContext";

function renderPage() {
  return render(
    <MemoryRouter>
      <PreferencesProvider>
        <ToastProvider>
          <AnalyzerPage />
        </ToastProvider>
      </PreferencesProvider>
    </MemoryRouter>,
  );
}

function mockFetch(handler: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  return vi.spyOn(globalThis, "fetch").mockImplementation((input, init) =>
    Promise.resolve(handler(String(input), init)),
  );
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("AnalyzerPage", () => {
  beforeEach(() => {
    window.localStorage.clear();
    mockFetch((url) => {
      if (url.endsWith("/api/models")) return json([]);
      if (url.includes("/api/history")) return json({ items: [], total: 0, page: 1, page_size: 5 });
      if (url.includes("/api/analytics/summary")) return json({ total: 0 });
      return json({});
    });
  });

  it("disables the Analyze button while the input is blank", () => {
    renderPage();
    expect(screen.getByRole("button", { name: /analyze sentiment/i })).toBeDisabled();
  });

  it("fills the textarea when an example chip is clicked", () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Negation example" }));
    expect(screen.getByLabelText("Feedback text")).toHaveValue(
      "I am not happy with the service, and the phone is not bad at all.",
    );
    expect(screen.getByRole("button", { name: /analyze sentiment/i })).toBeEnabled();
  });

  it("shows the model's real result and probabilities after analysis", async () => {
    mockFetch((url, init) => {
      if (url.endsWith("/api/models")) return json([]);
      if (url.endsWith("/api/analyze")) {
        const body = JSON.parse(String(init?.body));
        return json({
          id: null, text: body.text, sentiment: "Negative", confidence: 0.91,
          probabilities: { positive: 0.02, neutral: 0.07, negative: 0.91 },
          model: "roberta", model_label: "RoBERTa Transformer", processing_time_ms: 12,
          word_count: 6, character_count: 40, is_uncertain: false, uncertainty_message: null,
          chunks: 1, timestamp: new Date().toISOString(), saved: false,
        });
      }
      return json({ items: [], total: 0, page: 1, page_size: 5 });
    });
    renderPage();
    fireEvent.change(screen.getByLabelText("Feedback text"), { target: { value: "This is absolutely terrible." } });
    fireEvent.click(screen.getByRole("button", { name: /analyze sentiment/i }));
    await waitFor(() => expect(screen.getByTestId("prob-negative")).toHaveTextContent("91.0%"));
    expect(screen.getByTestId("prob-positive")).toHaveTextContent("2.0%");
    expect(screen.getAllByText("91.0%").length).toBeGreaterThan(0);
  });

  it("shows an honest error when the selected model is unavailable", async () => {
    mockFetch((url) => {
      if (url.endsWith("/api/models")) return json([]);
      if (url.endsWith("/api/analyze")) {
        return json({ error: { code: "model_unavailable", message: "Could not load the RoBERTa model.", model: "roberta", status: "unavailable" } }, 503);
      }
      return json({ items: [], total: 0, page: 1, page_size: 5 });
    });
    renderPage();
    fireEvent.change(screen.getByLabelText("Feedback text"), { target: { value: "great" } });
    fireEvent.click(screen.getByRole("button", { name: /analyze sentiment/i }));
    expect(await screen.findByText("This model is not available")).toBeInTheDocument();
    expect(screen.getByText("Could not load the RoBERTa model.")).toBeInTheDocument();
  });
});
