import { DeployFunction } from "hardhat-deploy/types";
import { HardhatRuntimeEnvironment } from "hardhat/types";

const func: DeployFunction = async function (hre: HardhatRuntimeEnvironment) {
  const { deployer } = await hre.getNamedAccounts();
  const { deploy } = hre.deployments;

  const deployedElection = await deploy("EncryptedElection", {
    from: deployer,
    log: true,
  });

  console.log(`EncryptedElection contract: `, deployedElection.address);
};
export default func;
func.id = "deploy_encrypted_election"; // id required to prevent reexecution
func.tags = ["EncryptedElection"];
