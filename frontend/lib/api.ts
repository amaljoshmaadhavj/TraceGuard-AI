/**
 * API service for TraceGuard AI Frontend
 * Handles all API calls to the FastAPI backend
 */

export const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8001";

export const api = {
  // Health check
  health: async () => {
    const response = await fetch(`${API_BASE_URL}/api/health`);
    return response.json();
  },

  // File operations
  files: {
    upload: async (file: File, category: string = "execution", notes: string = "") => {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("category", category);
      formData.append("notes", notes);

      const response = await fetch(`${API_BASE_URL}/api/files/upload`, {
        method: "POST",
        body: formData,
      });

      if (!response.ok) {
        throw new Error("Upload failed");
      }

      return response.json();
    },

    list: async () => {
      const response = await fetch(`${API_BASE_URL}/api/files/`);
      return response.json();
    },

    delete: async (fileId: string) => {
      const response = await fetch(`${API_BASE_URL}/api/files/${fileId}`, {
        method: "DELETE",
      });
      return response.json();
    },
  },

  // Investigation queries
  query: {
    submit: async (query: string, topK: number = 5) => {
      const response = await fetch(`${API_BASE_URL}/api/query/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ query, top_k: topK }),
      });

      if (!response.ok) {
        throw new Error("Query failed");
      }

      return response.json();
    },

    suggestions: async () => {
      const response = await fetch(`${API_BASE_URL}/api/query/suggestions`);
      return response.json();
    },

    history: async () => {
      const response = await fetch(`${API_BASE_URL}/api/query/history`);
      return response.json();
    },
  },

  // Statistics
  stats: {
    get: async () => {
      const response = await fetch(`${API_BASE_URL}/api/stats/`);
      return response.json();
    },

    timeline: async () => {
      const response = await fetch(`${API_BASE_URL}/api/stats/timeline`);
      return response.json();
    },
  },

  // Processing
  processing: {
    status: async () => {
      const response = await fetch(`${API_BASE_URL}/api/processing/status`, { cache: "no-store" });
      return response.json();
    },

    run: async () => {
      const response = await fetch(`${API_BASE_URL}/api/processing/run`, {
        method: "POST",
      });
      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        throw new Error(err.detail || "Failed to start processing");
      }
      return response.json();
    },

    logs: async () => {
      const response = await fetch(`${API_BASE_URL}/api/processing/logs`, { cache: "no-store" });
      return response.json();
    },
  },

  // Settings
  settings: {
    get: async () => {
      const response = await fetch(`${API_BASE_URL}/api/settings/`);
      return response.json();
    },

    update: async (settings: Record<string, any>) => {
      const response = await fetch(`${API_BASE_URL}/api/settings/`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(settings),
      });
      return response.json();
    },
  },
};
