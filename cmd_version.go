package main

import (
	"fmt"
	"os"

	"github.com/spf13/cobra"
)

func newVersionCmd(_ *App) *cobra.Command {
	return &cobra.Command{
		Use:   "version",
		Short: "Print " + cliName() + " version",
		Args:  cobra.NoArgs,
		RunE: func(cmd *cobra.Command, _ []string) error {
			return runVersion()
		},
	}
}

func runVersion() error {
	if cliName() == forkCommand {
		fmt.Fprint(os.Stdout, forkCommand+" ")
	}
	fmt.Fprintln(os.Stdout, currentVersion())
	return nil
}
