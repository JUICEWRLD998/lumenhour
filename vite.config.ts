import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    chunkSizeWarningLimit: 700,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: "stellar", test: /node_modules[\\/](@stellar|stellar-base|js-xdr)/ },
            { name: "ui", test: /node_modules[\\/](@heroui|@react-aria|@react-stately|motion)/ },
          ],
        },
      },
    },
  },
});
