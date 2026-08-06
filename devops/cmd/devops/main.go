package main

import (
	"fmt"
	"os"

	"github.com/WAH-ISHAN/backlist-npm/devops/internal/cli"
	"github.com/WAH-ISHAN/backlist-npm/devops/internal/logger"
)

func main() {
	// Initialize logger
	log := logger.New(logger.Config{
		Level:  logger.InfoLevel,
		Format: logger.FormatJSON,
	})

	// Create CLI application
	app := cli.New(cli.Config{
		Name:    "devops",
		Version: "1.0.0",
		Logger:  log,
	})

	// Run CLI and handle exit
	if err := app.Run(os.Args); err != nil {
		fmt.Fprintf(os.Stderr, "Error: %v\n", err)
		os.Exit(1)
	}
}
